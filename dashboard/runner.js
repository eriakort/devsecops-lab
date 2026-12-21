// The ONLY code in the dashboard that starts a process.
//
// Rules (see dashboard/README.md, "Security rules"):
// - the complete list of runnable actions is planFor() below; anything else is refused
// - a mission id is looked up in missions.js; nothing from the request reaches argv as-is
// - processes start WITHOUT a shell (spawn/execFile with an argument list)
// - one job at a time: everything shares one cluster and one Docker daemon
// - every job has a timeout; on timeout the whole process group is killed (kubectl, docker...)
// - output kept in memory is capped
// - the lab status line uses a second fixed list (PROBES): read-only commands, short timeout
'use strict';

const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const { byId } = require('./missions.js');

const LOG_LIMIT = 256 * 1024; // characters of output kept per job
const KEEP_JOBS = 20;
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const MIN = 60 * 1000;

// Commands the terminal page may run. No shell: the request is split on whitespace and the
// first word must be in this set. Anything with shell metacharacters is refused.
const ALLOWED_COMMANDS = new Set([
  'kubectl', 'trivy', 'cosign', 'helm', 'kind', 'gitleaks', 'semgrep',
  'docker', 'ls', 'cat', 'pwd', 'which', 'echo', 'curl', 'git',
]);
const CMD_FORBIDDEN = /[;&|`$(){}<>\n\r\\'"]/;
const CMD_MAX = 200;

function planForCmd(raw) {
  const s = String(raw || '').trim();
  if (!s || s.length > CMD_MAX || CMD_FORBIDDEN.test(s)) return null;
  const args = s.split(/\s+/);
  const cmd = args[0];
  if (!ALLOWED_COMMANDS.has(cmd)) return null;
  // A few extra guards for the more powerful tools.
  if (cmd === 'docker' && /^(rm|rmi|system|volume|network|prune|kill|stop|restart|exec|run)$/.test(args[1] || '')) return null;
  if (cmd === 'kubectl' && /^(delete|apply|create|edit|replace|patch|exec|cp|port-forward)$/.test(args[1] || '')) return null;
  if (cmd === 'git' && /^(push|reset|clean|rebase|commit|checkout|branch|tag)$/.test(args[1] || '')) return null;
  return { action: 'cmd', mission: null, command: cmd, args: args.slice(1), display: s, timeoutMs: 5 * MIN };
}

// Everything the dashboard can run.
function planFor(action, missionId) {
  if (action === 'cmd') return planForCmd(missionId);
  const m = missionId == null ? null : byId(String(missionId));
  switch (action) {
    case 'check': // a ticket's automated check (ticket 04 builds an image; 09 starts probe pods)
      if (!m || !m.check) return null;
      return { action, mission: m.id, command: 'bash', args: ['scripts/check.sh', m.check, '--json'], display: `./scripts/check.sh ${m.check}`, timeoutMs: 15 * MIN };
    case 'incident': // a ticket's simulation script
      if (!m || !m.incident) return null;
      return { action, mission: m.id, command: 'bash', args: [m.incident.script], display: `./${m.incident.script}`, timeoutMs: 5 * MIN };
    case 'lab-up': // creating the cluster and building the image can take several minutes
      if (missionId != null) return null;
      return { action, mission: null, command: 'bash', args: ['scripts/lab-up.sh'], display: './scripts/lab-up.sh', timeoutMs: 30 * MIN };
    case 'lab-reset':
      if (missionId != null) return null;
      return { action, mission: null, command: 'bash', args: ['scripts/lab-reset.sh'], display: './scripts/lab-reset.sh', timeoutMs: 10 * MIN };
    default:
      return null;
  }
}

// Read-only commands for the lab status line. Fixed argv, short timeout.
const PROBES = {
  clusters: ['kind', ['get', 'clusters']],
  pods: ['kubectl', ['--context', 'kind-lab', 'get', 'pods', '-A', '--no-headers', '--request-timeout=4s']],
};
const STATUS_TTL_MS = 4000; // normal cache; an explicit refresh may ask for a result at most 1 s old
const FRESH_TTL_MS = 1000;

class Runner {
  // timeoutMs: one timeout for every action (tests); otherwise each action's own from planFor().
  constructor({ root, timeoutMs = null, spawnImpl = spawn, execFileImpl = execFile, killImpl = process.kill, onFinish = () => {}, env = process.env } = {}) {
    if (!root) throw new Error('Runner needs the repository root');
    Object.assign(this, { root, timeoutMs, spawnImpl, execFileImpl, killImpl, onFinish, env });
    this.jobs = new Map(); // id -> job (newest last)
    this.active = null;
    this.statusCache = null;
  }

  get busy() { return this.active !== null; }

  // -> { job } | { error: 'not-allowed' | 'busy', job? }
  start(action, missionId) {
    const plan = planFor(action, missionId);
    if (!plan) return { error: 'not-allowed' };
    if (this.active) return { error: 'busy', job: this.view(this.active) };
    const timeoutMs = this.timeoutMs || plan.timeoutMs;

    const job = {
      id: crypto.randomUUID(), action, mission: plan.mission, display: plan.display,
      state: 'running', startedAt: new Date().toISOString(), endedAt: null,
      exitCode: null, signal: null, result: null, error: null,
      stdout: '', log: '', logTruncated: false, timedOut: false,
    };
    this.jobs.set(job.id, job);
    while (this.jobs.size > KEEP_JOBS) this.jobs.delete(this.jobs.keys().next().value);
    this.active = job;
    this.statusCache = null; // the lab may be about to change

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

    // A check's stdout is its JSON result; for every other job stdout is part of the output.
    child.stdout.on('data', d => {
      if (action === 'check') { if (job.stdout.length < LOG_LIMIT) job.stdout += d.toString('utf8'); }
      else this.append(job, d.toString('utf8'));
    });
    child.stderr.on('data', d => this.append(job, d.toString('utf8')));
    child.on('error', e => this.finish(job, { error: 'could not start: ' + e.message }));
    child.on('close', (code, signal) => this.finish(job, { code, signal }));

    job.timer = setTimeout(() => {
      job.timedOut = true;
      this.append(job, `\n[dashboard] stopped after ${Math.round(timeoutMs / 1000)} s (timeout)\n`);
      this.killGroup(job, 'SIGTERM');
      job.killTimer = setTimeout(() => this.killGroup(job, 'SIGKILL'), 5000);
    }, timeoutMs);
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
    if (job.action === 'check') job.result = parseResult(job.stdout, job.mission);
    const exit = code === null ? signal : code;
    if (error) { job.state = 'error'; job.error = error; }
    else if (job.timedOut) { job.state = 'timeout'; job.error = 'It took too long and was stopped.'; }
    else if (job.action === 'check') {
      if (job.result) job.state = 'done';
      else { job.state = 'error'; job.error = `The check ended without a result (exit ${exit}). See the output.`; }
    } else if (code === 0) job.state = 'done';
    else { job.state = 'failed'; job.error = `Ended with exit status ${exit}. See the output.`; }
    if (this.active === job) this.active = null;
    this.statusCache = null;
    try { this.onFinish(this.view(job)); } catch (e) { console.error('onFinish failed:', e); }
  }

  get(id, since) { const j = this.jobs.get(String(id)); return j ? this.view(j, since) : null; }
  latest() { const all = [...this.jobs.values()]; return all.length ? this.view(all[all.length - 1]) : null; }
  current() { return this.active ? this.view(this.active) : null; }

  // What leaves the server: no pid, no timers, no raw stdout. With `since`, only the output
  // after that many characters, so live output does not resend everything every second.
  view(j, since) {
    const from = Number.isInteger(since) && since >= 0 && since <= j.log.length ? since : 0;
    return {
      id: j.id, action: j.action, mission: j.mission, display: j.display, state: j.state,
      startedAt: j.startedAt, endedAt: j.endedAt, exitCode: j.exitCode, error: j.error,
      result: j.result, log: j.log.slice(from), logOffset: from, logLength: j.log.length, logTruncated: j.logTruncated,
    };
  }

  // ---------- lab status (read-only probes) ----------
  probe(name) {
    const [cmd, args] = PROBES[name];
    return new Promise(resolve => {
      try {
        this.execFileImpl(cmd, args, { cwd: this.root, shell: false, timeout: 6000, maxBuffer: 1024 * 1024, env: this.env }, (err, stdout) => {
          if (err && err.code === 'ENOENT') return resolve({ missing: true });
          resolve({ ok: !err, stdout: String(stdout || '') });
        });
      } catch (_) { resolve({ ok: false, stdout: '' }); }
    });
  }

  // cluster: 'running' | 'absent' | 'tools-missing' | 'unknown'; pods counted when running.
  // fresh: the user pressed Refresh, so a 4-second-old answer is too old (1 s is the floor).
  async labStatus({ fresh = false } = {}) {
    const ttl = fresh ? FRESH_TTL_MS : STATUS_TTL_MS;
    if (this.statusCache && Date.now() - this.statusCache.time < ttl) return this.statusCache.value;
    const value = { cluster: 'unknown', pods: null, checkedAt: new Date().toISOString() };
    const c = await this.probe('clusters');
    if (c.missing) value.cluster = 'tools-missing';
    else if (c.ok) value.cluster = c.stdout.split('\n').map(s => s.trim()).includes('lab') ? 'running' : 'absent';
    if (value.cluster === 'running') {
      const p = await this.probe('pods');
      if (p.ok) {
        // NAMESPACE NAME READY STATUS ... ; ready = Completed, or Running with every container ready
        const rows = p.stdout.split('\n').map(l => l.trim().split(/\s+/)).filter(r => r.length >= 4);
        const notReady = rows.filter(r => !(r[3] === 'Completed' || (r[3] === 'Running' && /^(\d+)\/\1$/.test(r[2]))));
        value.pods = { total: rows.length, notReady: notReady.length };
      }
    }
    this.statusCache = { time: Date.now(), value };
    return value;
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

module.exports = { Runner, planFor, planForCmd, parseResult, PROBES, ALLOWED_COMMANDS };
