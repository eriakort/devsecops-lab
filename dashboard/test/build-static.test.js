'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { build, staticIndex, safeOutDir } = require('../build-static.js');
const { createServer, SECURITY_HEADERS } = require('../server.js');
const { Runner } = require('../runner.js');
const { Progress } = require('../progress.js');
const { MISSIONS } = require('../missions.js');

const ROOT = path.resolve(__dirname, '..', '..');
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab-static-')), 'dashboard');

test('builds the page, the mission list and one JSON file per ticket, nothing else', () => {
  const out = tmp();
  build(out, 'octo/lab');
  const files = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.relative(out, path.join(d, e.name)))));
  walk(out);
  assert.deepEqual(files.sort(), ['app.js', 'data/missions.json', ...MISSIONS.map(m => `data/tickets/${m.id}.json`), 'favicon.svg', 'index.html', 'markdown-lite.js', 'style.css'].sort());
  for (const m of MISSIONS) {
    const t = JSON.parse(fs.readFileSync(path.join(out, 'data/tickets', m.id + '.json'), 'utf8'));
    assert.equal(t.markdown, fs.readFileSync(path.join(ROOT, m.ticket), 'utf8'));
  }
});

test('the static mission list is exactly what the server API sends', async () => {
  const out = tmp();
  build(out);
  const server = createServer({ root: ROOT, env: {}, runner: new Runner({ root: ROOT, spawnImpl: () => { throw new Error('no'); } }), progress: new Progress(path.join(path.dirname(out), 'p.json')) });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const api = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: server.address().port, path: '/api/missions' }, res => {
    let d = ''; res.on('data', c => { d += c; }); res.on('end', () => resolve(JSON.parse(d)));
  }).on('error', reject));
  server.close();
  const file = JSON.parse(fs.readFileSync(path.join(out, 'data/missions.json'), 'utf8'));
  assert.deepEqual(file.sections, api.sections);
  assert.deepEqual(file.missions, api.missions);
});

test('index.html carries the server\'s security policy and the static-mode tags', () => {
  const html = staticIndex(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), 'octo/lab');
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${SECURITY_HEADERS['Content-Security-Policy']}">`));
  assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
  assert.ok(html.includes('<meta name="lab-mode" content="static">'));
  assert.ok(html.includes('<meta name="lab-repo" content="octo/lab">'));
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'the policy comes before any script');
  assert.ok(!staticIndex('<meta charset="utf-8">', '').includes('lab-repo'));
});

test('refuses a bad repo name and dangerous output folders', () => {
  assert.throws(() => build(tmp(), 'evil"/><script>'), /not an owner\/repo/);
  assert.throws(() => build(tmp(), 'a/b/c'), /not an owner\/repo/);
  // safeOutDir only checks (it never deletes), so these are safe to test
  for (const d of [ROOT, ROOT + path.sep, path.dirname(ROOT), path.parse(ROOT).root, '.', '..']) {
    assert.throws(() => safeOutDir(path.isAbsolute(d) ? d : path.join(ROOT, d)), /refusing/, d);
  }
  assert.equal(safeOutDir(path.join(ROOT, '_site', 'dashboard')), path.join(ROOT, '_site', 'dashboard'));
});
