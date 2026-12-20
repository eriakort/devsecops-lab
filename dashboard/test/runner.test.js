'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { Runner, planFor, parseResult } = require('../runner.js');
const { fakeSpawn, resultJSON, waitFor } = require('./helpers.js');

const ROOT = path.resolve(__dirname, '..', '..');

test('planFor: the complete list of what can run', () => {
  const pick = p => p && { mission: p.mission, command: p.command, args: p.args };
  assert.deepEqual(pick(planFor('check', '07')), { mission: '07', command: 'bash', args: ['scripts/check.sh', '07', '--json'] });
  assert.deepEqual(pick(planFor('incident', '02')), { mission: '02', command: 'bash', args: ['incidents/02-leaked-key.sh'] });
  assert.deepEqual(pick(planFor('incident', '08')), { mission: '08', command: 'bash', args: ['incidents/08-stolen-token.sh'] });
  assert.deepEqual(pick(planFor('incident', '11')), { mission: '11', command: 'bash', args: ['incidents/11-cryptominer.sh'] });
  assert.deepEqual(pick(planFor('incident', '12')), { mission: '12', command: 'bash', args: ['incidents/12-pwn-request.sh'] });
  assert.deepEqual(pick(planFor('incident', '13')), { mission: '13', command: 'bash', args: ['incidents/13-pth-implant.sh'] });
  assert.deepEqual(pick(planFor('check', '14')), { mission: '14', command: 'bash', args: ['scripts/check.sh', '14', '--json'] });
  assert.deepEqual(pick(planFor('lab-up')), { mission: null, command: 'bash', args: ['scripts/lab-up.sh'] });
  assert.deepEqual(pick(planFor('lab-reset')), { mission: null, command: 'bash', args: ['scripts/lab-reset.sh'] });
  for (const [action, id] of [['check', '00'], ['check', '15'], ['incident', '14'], ['check', '99'], ['check', '07; rm -rf /'], ['check', '07 --x'], ['check', '../07'],
    ['check', ''], ['check', null], ['incident', '07'], ['incident', '00'], ['incident', '02;id'], ['incident', null],
    ['lab-up', '07'], ['lab-reset', '02'], ['run', '07'], ['__proto__', '07'], ['constructor', '07'], ['toString', null]]) {
    assert.equal(planFor(action, id), null, `${action} ${id}`);
  }
});

test('each action has its own timeout; lab-up gets the longest', () => {
  assert.ok(planFor('lab-up').timeoutMs > planFor('check', '04').timeoutMs);
  assert.ok(planFor('check', '04').timeoutMs > planFor('incident', '11').timeoutMs);
});

test('non-check jobs: stdout is output, exit status decides done/failed', async () => {
  for (const [code, state] of [[0, 'done'], [1, 'failed'], [127, 'failed']]) {
    const { spawnImpl, calls } = fakeSpawn();
    const r = new Runner({ root: ROOT, spawnImpl });
    const { job } = r.start('lab-up');
    calls[0].child.finish({ stdout: '>> Creating kind cluster\n', stderr: 'warning\n', code });
    await waitFor(() => !r.busy);
    const j = r.get(job.id);
    assert.equal(j.state, state, `exit ${code}`);
    assert.match(j.log, /Creating kind cluster/);
    assert.equal(j.result, null);
    if (state === 'failed') assert.match(j.error, new RegExp(`exit status ${code}`));
  }
});

test('live output: only what came after `since`', async () => {
  const { spawnImpl, calls } = fakeSpawn();
  const r = new Runner({ root: ROOT, spawnImpl });
  const { job } = r.start('incident', '11');
  calls[0].child.stdout.write('first line\n');
  await waitFor(() => r.get(job.id).logLength === 11);
  const a = r.get(job.id, 0);
  assert.equal(a.log, 'first line\n');
  calls[0].child.stdout.write('second\n');
  await waitFor(() => r.get(job.id).logLength === 18);
  const b = r.get(job.id, a.logLength);
  assert.deepEqual([b.log, b.logOffset, b.logLength], ['second\n', 11, 18]);
  assert.equal(r.get(job.id, 999).logOffset, 0, 'a bad offset sends everything');
  calls[0].child.finish({ code: 0 });
});

function fakeExec(answers) {
  const calls = [];
  const impl = (cmd, args, opts, cb) => {
    calls.push({ cmd, args, opts });
    const a = answers[cmd];
    if (a === 'missing') return setImmediate(() => cb(Object.assign(new Error('spawn ' + cmd + ' ENOENT'), { code: 'ENOENT' }), '', ''));
    if (a instanceof Error) return setImmediate(() => cb(a, '', ''));
    setImmediate(() => cb(null, a || '', ''));
  };
  return { impl, calls };
}

test('lab status: cluster and pods, from fixed read-only commands', async () => {
  const pods = [
    'kube-system   coredns-1        1/1   Running     0   5m',
    'shopfast      shopfast-abc     1/1   Running     0   2m',
    'shopfast      payments-def     0/1   Running     0   2m',
    'monitoring    miner-x          0/1   CrashLoopBackOff 3 1m',
    'default       job-done         0/1   Completed   0   9m',
  ].join('\n');
  const ex = fakeExec({ kind: 'lab\n', kubectl: pods });
  const r = new Runner({ root: ROOT, execFileImpl: ex.impl });
  const s = await r.labStatus();
  assert.equal(s.cluster, 'running');
  assert.deepEqual(s.pods, { total: 5, notReady: 2 });
  assert.deepEqual(ex.calls.map(c => [c.cmd, c.args, c.opts.shell]), [
    ['kind', ['get', 'clusters'], false],
    ['kubectl', ['--context', 'kind-lab', 'get', 'pods', '-A', '--no-headers', '--request-timeout=4s'], false],
  ]);
  await r.labStatus();
  assert.equal(ex.calls.length, 2, 'cached for a few seconds');
  await r.labStatus({ fresh: true });
  assert.equal(ex.calls.length, 2, 'even a refresh reuses an answer under 1 s old');
  r.statusCache.time -= 1500;
  await r.labStatus();
  assert.equal(ex.calls.length, 2, 'a 1.5 s old answer is fine normally');
  await r.labStatus({ fresh: true });
  assert.equal(ex.calls.length, 4, 'but not for an explicit refresh');
});

test('lab status: no cluster, kind missing, kind failing', async () => {
  assert.equal((await new Runner({ root: ROOT, execFileImpl: fakeExec({ kind: 'other\n' }).impl }).labStatus()).cluster, 'absent');
  assert.equal((await new Runner({ root: ROOT, execFileImpl: fakeExec({ kind: 'No kind clusters found.\n' }).impl }).labStatus()).cluster, 'absent');
  assert.equal((await new Runner({ root: ROOT, execFileImpl: fakeExec({ kind: 'missing' }).impl }).labStatus()).cluster, 'tools-missing');
  assert.equal((await new Runner({ root: ROOT, execFileImpl: fakeExec({ kind: new Error('boom') }).impl }).labStatus()).cluster, 'unknown');
  const s = await new Runner({ root: ROOT, execFileImpl: fakeExec({ kind: 'lab\n', kubectl: new Error('connection refused') }).impl }).labStatus();
  assert.deepEqual([s.cluster, s.pods], ['running', null]);
});

test('starts the check without a shell, in its own process group', () => {
  const { spawnImpl, calls } = fakeSpawn();
  const r = new Runner({ root: ROOT, spawnImpl });
  const { job } = r.start('check', '05');
  assert.equal(job.state, 'running');
  assert.equal(calls.length, 1);
  const { command, args, options } = calls[0];
  assert.equal(command, 'bash');
  assert.deepEqual(args, ['scripts/check.sh', '05', '--json']);
  assert.equal(options.shell, false);
  assert.equal(options.detached, true);
  assert.equal(options.cwd, ROOT);
  assert.equal(options.env.NO_COLOR, '1');
});

test('refuses what is not allowed, and runs one job at a time', async () => {
  const { spawnImpl, calls } = fakeSpawn();
  const r = new Runner({ root: ROOT, spawnImpl });
  assert.deepEqual(r.start('check', '00'), { error: 'not-allowed' });
  const first = r.start('check', '06').job;
  const second = r.start('check', '07');
  assert.equal(second.error, 'busy');
  assert.equal(second.job.id, first.id);
  assert.equal(calls.length, 1);
  calls[0].child.finish({ stdout: resultJSON('06', true, [{ status: 'PASS', label: 'ok' }]) });
  await waitFor(() => !r.busy);
  assert.ok(r.start('check', '07').job);
});

test('a finished check gives a parsed result, clean output and calls onFinish', async () => {
  const { spawnImpl, calls } = fakeSpawn();
  const finished = [];
  const r = new Runner({ root: ROOT, spawnImpl, onFinish: j => finished.push(j) });
  const { job } = r.start('check', '07');
  calls[0].child.finish({ stdout: resultJSON('07', false, [{ status: 'PASS', label: 'not privileged' }, { status: 'FAIL', label: 'no hostPath' }]), stderr: 'Ticket 07\n  \u001b[31mFAIL\u001b[0m no hostPath\n', code: 1 });
  await waitFor(() => finished.length === 1);
  const j = r.get(job.id);
  assert.equal(j.state, 'done');
  assert.equal(j.exitCode, 1);
  assert.deepEqual(j.result.results.map(x => x.status), ['PASS', 'FAIL']);
  assert.equal(j.log, 'Ticket 07\n  FAIL no hostPath\n'); // colour codes removed
  assert.equal(finished[0].id, job.id);
  assert.ok(!('pid' in j) && !('stdout' in j), 'internal fields stay internal');
});

test('a result for another ticket, or garbage, is not accepted', async () => {
  for (const stdout of [resultJSON('08', true, []), 'not json\n', '{"ticket":"07"}\n', '']) {
    const { spawnImpl, calls } = fakeSpawn();
    const r = new Runner({ root: ROOT, spawnImpl });
    const { job } = r.start('check', '07');
    calls[0].child.finish({ stdout });
    await waitFor(() => !r.busy);
    assert.equal(r.get(job.id).state, 'error', JSON.stringify(stdout));
    assert.equal(r.get(job.id).result, null);
  }
});

test('timeout kills the whole process group', async () => {
  const { spawnImpl, calls } = fakeSpawn();
  const kills = [];
  const r = new Runner({ root: ROOT, spawnImpl, timeoutMs: 30, killImpl: (pid, sig) => kills.push([pid, sig]) });
  const { job } = r.start('check', '09');
  await waitFor(() => kills.length > 0);
  assert.deepEqual(kills[0], [-calls[0].child.pid, 'SIGTERM']); // negative pid = process group
  calls[0].child.finish({ code: null, signal: 'SIGTERM' });
  await waitFor(() => !r.busy);
  assert.equal(r.get(job.id).state, 'timeout');
  assert.match(r.get(job.id).log, /timeout/);
});

test('a process that cannot start is reported, and the runner is free again', () => {
  const r = new Runner({ root: ROOT, spawnImpl: () => { throw new Error('ENOENT'); } });
  const { job } = r.start('check', '03');
  assert.equal(job.state, 'error');
  assert.match(job.error, /ENOENT/);
  assert.equal(r.busy, false);
});

test('output is capped', async () => {
  const { spawnImpl, calls } = fakeSpawn();
  const r = new Runner({ root: ROOT, spawnImpl });
  const { job } = r.start('check', '04');
  calls[0].child.finish({ stderr: 'x'.repeat(400 * 1024), stdout: resultJSON('04', true, []) });
  await waitFor(() => !r.busy);
  const j = r.get(job.id);
  assert.ok(j.log.length < 260 * 1024);
  assert.equal(j.logTruncated, true);
});

test('parseResult keeps only well-formed results', () => {
  const r = parseResult(JSON.stringify({ ticket: '05', title: 't', ok: false, failed: 1, results: [{ status: 'FAIL', label: 'x' }, { status: 'EVIL', label: 'y' }, { status: 'PASS' }, null] }), '05');
  assert.deepEqual(r.results, [{ status: 'FAIL', label: 'x' }]);
});

// One real run: bash + the real check.sh in --json mode. Ticket 06 needs no cluster or tools.
test('real check.sh run, end to end', async () => {
  const r = new Runner({ root: ROOT, timeoutMs: 60000 });
  const { job } = r.start('check', '06');
  await waitFor(() => !r.busy, 60000);
  const j = r.get(job.id);
  assert.equal(j.state, 'done', j.error + '\n' + j.log);
  assert.equal(j.result.ticket, '06');
  assert.ok(j.result.results.length >= 1);
  assert.match(j.log, /Ticket 06/);
});
