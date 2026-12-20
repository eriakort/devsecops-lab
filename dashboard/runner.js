// The ONLY code in the dashboard that starts a process.
//
// Rules (see dashboard/README.md, "Security rules"):
// - the complete list of runnable actions is planFor() below; anything else is refused
// - the mission id is looked up in missions.js; nothing from the request reaches argv as-is
// - processes start WITHOUT a shell (spawn with an argument list), so ; | $( ) mean nothing
// - one job at a time: checks share one cluster and one Docker daemon
// - every job has a timeout; on timeout the whole process group is killed (kubectl, docker...)
// - output kept in memory is capped
'use strict';

const { spawn } = require('child_process');
const crypto = require('crypto');
const { byId } = require('./missions.js');

const LOG_LIMIT = 256 * 1024; // bytes of output kept per job
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000; // ticket 04 builds and scans an image; 09 starts probe pods
const KEEP_JOBS = 20;
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

// Everything the dashboard can run. Phase 3 adds incidents and lab controls HERE, nowhere else.
function planFor(action, missionId) {
  const m = byId(String(missionId));
  if (action === 'check' && m && m.check) {
    return { mission: m.id, command: 'bash', args: ['scripts/check.sh', m.check, '--json'], display: `./scripts/check.sh ${m.check}` };
  }
  return null;
}

class Runner {
  constructor({ root, timeoutMs = DEFAULT_TIMEOUT_MS, spawnImpl = spawn, killImpl = process.kill, onFinish = () => {}, env = process.env } = {}) {
    if (!root) throw new Error('Runner needs the repository root');
    Object.assign(this, { root, timeoutMs, spawnImpl, killImpl, onFinish, env });
    this.jobs = new Map(); // id -> job (newest last)
    this.active = null;
  }

  get busy() { return this.active !== null; }

  // -> { job } | { error: 'not-allowed' | 'busy', job? }
  start(action, missionId) {
    const plan = planFor(action, missionId);
    if (!plan) return { error: 'not-allowed' };
    if (this.active) return { error: 'busy', job: this.view(this.active) };

    const job = {
      id: crypto.randomUUID(), action, mission: plan.mission, display: plan.display,
      state: 'running', startedAt: new Date().toISOString(), endedAt: null,
      exitCode: null, signal: null, result: null, error: null,
      stdout: '', log: '', logTruncated: false, timedOut: false,
    };
    this.jobs.set(job.id, job);
    while (this.jobs.size > KEEP_JOBS) this.jobs.delete(this.jobs.keys().next().value);
    this.active = job;

    let child;
    try {
      child = this.spawnImpl(plan.command, plan.args, {
        cwd: this.root,
        shell: false,
        detached: true, // own process group, so a timeout can stop everything it started
        stdio: ['ignore', 'pipe', 'pipe'],
        env: Object.assign({}, this.env, { NO_COLOR: '1', LAB_DASHBOARD_JOB: job.id }),
      });
    } catch (e) {
      this.finish(job, { error: 'could not start: ' + e.message });
      return { job: this.view(job) };
    }
    job.pid = child.pid;

    child.stdout.on('data', d => { if (job.stdout.length < LOG_LIMIT) job.stdout += d.toString('utf8'); });
    child.stderr.on('data', d => this.append(job, d.toString('utf8')));
    child.on('error', e => this.finish(job, { error: 'could not start: ' + e.message }));
    child.on('close', (code, signal) => this.finish(job, { code, signal }));

    job.timer = setTimeout(() => {
      job.timedOut = true;
      this.append(job, `\n[dashboard] stopped after ${Math.round(this.timeoutMs / 1000)} s (timeout)\n`);
      this.killGroup(job, 'SIGTERM');
      job.killTimer = setTimeout(() => this.killGroup(job, 'SIGKILL'), 5000);
    }, this.timeoutMs);
    if (job.timer.unref) job.timer.unref();

    return { job: this.view(job) };
  }

  killGroup(job, sig) {
    if (!job.pid) return;
    try { this.killImpl(-job.pid, sig); } catch (_) { /* already gone */ }
  }

  append(job, text) {
    if (job.logTruncated) return;
    const clean = text.replace(ANSI, '').replace(/\r(?!\n)/g, '\n');
    if (job.log.length + clean.length > LOG_LIMIT) {
      job.log += clean.slice(0, LOG_LIMIT - job.log.length) + '\n[dashboard] output truncated\n';
      job.logTruncated = true;
    } else job.log += clean;
  }

  finish(job, { code = null, signal = null, error = null }) {
    if (job.state !== 'running') return; // 'error' and 'close' can both arrive
    clearTimeout(job.timer);
    clearTimeout(job.killTimer);
    job.exitCode = code;
    job.signal = signal;
    job.endedAt = new Date().toISOString();
    job.result = parseResult(job.stdout, job.mission);
    if (error) { job.state = 'error'; job.error = error; }
    else if (job.timedOut) { job.state = 'timeout'; job.error = 'The check took too long and was stopped.'; }
    else if (job.result) job.state = 'done';
    else { job.state = 'error'; job.error = `The check ended without a result (exit ${code === null ? signal : code}). See the output.`; }
    if (this.active === job) this.active = null;
    try { this.onFinish(this.view(job)); } catch (e) { console.error('onFinish failed:', e); }
  }

  get(id) { const j = this.jobs.get(String(id)); return j ? this.view(j) : null; }
  latest() { const all = [...this.jobs.values()]; return all.length ? this.view(all[all.length - 1]) : null; }
  current() { return this.active ? this.view(this.active) : null; }

  // What leaves the server: no pid, no timers, no raw stdout.
  view(j) {
    return {
      id: j.id, action: j.action, mission: j.mission, display: j.display, state: j.state,
      startedAt: j.startedAt, endedAt: j.endedAt, exitCode: j.exitCode, error: j.error,
      result: j.result, log: j.log, logTruncated: j.logTruncated,
    };
  }
}

// check.sh --json prints one JSON object on its last stdout line. Accept it only if it has the
// expected shape and belongs to the mission that was run.
function parseResult(stdout, mission) {
  const line = String(stdout).trim().split('\n').pop();
  if (!line) return null;
  let d;
  try { d = JSON.parse(line); } catch (_) { return null; }
  if (!d || typeof d !== 'object' || d.ticket !== mission || typeof d.ok !== 'boolean' || !Array.isArray(d.results)) return null;
  const results = d.results
    .filter(r => r && ['PASS', 'FAIL', 'WARN'].includes(r.status) && typeof r.label === 'string')
    .map(r => ({ status: r.status, label: r.label.slice(0, 500) }));
  return { ticket: d.ticket, title: String(d.title || ''), ok: d.ok, failed: Number(d.failed) || 0, results };
}

module.exports = { Runner, planFor, parseResult };
