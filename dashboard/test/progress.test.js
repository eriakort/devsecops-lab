'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Progress } = require('../progress.js');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab-progress-')), '.lab', 'progress.json');

test('records, saves and loads results', () => {
  const file = tmpFile();
  const p = new Progress(file);
  assert.deepEqual(p.get().tickets, {});
  p.record('07', { ok: true, failed: 0, results: [{ status: 'PASS', label: 'not privileged' }] }, '2026-12-20T10:00:00.000Z');
  p.record('05', { ok: false, failed: 2, results: [{ status: 'FAIL', label: 'x' }] }, '2026-12-20T10:01:00.000Z');
  const again = new Progress(file).get();
  assert.equal(again.passing, 1);
  assert.equal(again.checkable, 14);
  assert.deepEqual(again.tickets['07'], { ok: true, failed: 0, results: [{ status: 'PASS', label: 'not privileged' }], at: '2026-12-20T10:00:00.000Z' });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['progress.json'], 'no temp files left behind');
});

test('ignores tickets without a check and malformed entries', () => {
  const file = tmpFile();
  const p = new Progress(file);
  p.record('00', { ok: true, results: [] });
  p.record('99', { ok: true, results: [] });
  p.record('07', null);
  assert.deepEqual(p.get().tickets, {});
});

test('a broken or foreign file is ignored, not trusted', () => {
  for (const content of ['{not json', '[]', '{"version":99,"tickets":{"07":{"ok":true}}}', '{"version":1,"tickets":{"07":{"ok":"yes"},"__proto__":{"ok":true},"x":{"ok":true}}}']) {
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    assert.deepEqual(new Progress(file).get().tickets, {}, content);
  }
});
