'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { Runner, planFor, parseResult } = require('../runner.js');
const { fakeSpawn, resultJSON, waitFor } = require('./helpers.js');

const ROOT = path.resolve(__dirname, '..', '..');

test('planFor: only checks of tickets that have one, by mission id', () => {
  assert.deepEqual(planFor('check', '07'), { mission: '07', command: 'bash', args: ['scripts/check.sh', '07', '--json'], display: './scripts/check.sh 07' });
  for (const [action, id] of [['check', '00'], ['check', '12'], ['check', '99'], ['check', '07; rm -rf /'], ['check', '07 --x'], ['check', '../07'],
    ['check', ''], ['check', null], ['run', '07'], ['incident', '02'], ['__proto__', '07'], ['constructor', '07']]) {
    assert.equal(planFor(action, id), null, `${action} ${id}`);
  }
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
