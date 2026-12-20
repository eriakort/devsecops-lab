'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { createServer, listenHost, hostAllowed, originAllowed, trustedHosts } = require('../server.js');
const { Runner } = require('../runner.js');
const { Progress } = require('../progress.js');
const { fakeSpawn, resultJSON, waitFor } = require('./helpers.js');

const ROOT = path.resolve(__dirname, '..', '..');
const CODESPACE_ENV = { CODESPACE_NAME: 'octo-lab-x1', GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev' };

// A server with a fake process starter and a throw-away progress file.
async function start(env = {}) {
  const fake = fakeSpawn();
  const runner = new Runner({ root: ROOT, spawnImpl: fake.spawnImpl });
  const progress = new Progress(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab-srv-')), 'progress.json'));
  const server = createServer({ root: ROOT, env, port: 4173, runner, progress });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, fake, port: server.address().port, close: () => new Promise(r => server.close(r)) };
}

// Raw request, so paths and headers are sent exactly as written (fetch would normalise them).
function req(port, method, rawPath, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: rawPath, headers: Object.assign({ Host: `127.0.0.1:${port}` }, headers) }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data, json: () => JSON.parse(data) }));
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}

let s;
test.before(async () => { s = await start(); });
test.after(() => s.close());
const get = (p, h) => req(s.port, 'GET', p, h);

// ---------- reading ----------
test('serves the page with a strict CSP', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-security-policy'], /default-src 'none'; script-src 'self'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.ok(!/<script>(?!<\/script>)/.test(r.body) && !/\sstyle="/.test(r.body), 'no inline script or style');
});

test('every static file is served', async () => {
  for (const p of ['/index.html', '/style.css', '/app.js', '/markdown-lite.js', '/favicon.svg']) assert.equal((await get(p)).status, 200, p);
});

test('missions API lists all 16 tickets with commands, and no file paths', async () => {
  const d = (await get('/api/missions')).json();
  assert.equal(d.missions.length, 16);
  assert.deepEqual(d.missions.find(m => m.id === '07').check, { command: './scripts/check.sh 07' });
  assert.ok(!JSON.stringify(d).includes('tickets/'));
});

test('ticket text by mission id', async () => {
  assert.match((await get('/api/missions/07/ticket')).json().markdown, /^# Ticket 07:/);
  assert.equal((await get('/api/missions/99/ticket')).status, 404);
});

test('nothing outside the allow-list is reachable', async () => {
  for (const p of ['/../README.md', '/%2e%2e/README.md', '/..%2fREADME.md', '/README.md', '/app/config.py', '/dashboard/server.js', '/dashboard/runner.js',
    '/tickets/07-harden-deployment.md', '/api/missions/..%2F..%2FREADME/ticket', '/api/missions/07/../../../README.md', '//etc/passwd', '/.git/config', '/.lab/progress.json',
    '/api/jobs/../../README.md', '/api/jobs/not-a-uuid']) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    assert.ok(!/ShopFast|\[core\]|root:/.test(r.body), `${p} leaked content`);
  }
});

test('session token: readable by our own page only, never cached', async () => {
  const r = await get('/api/session');
  assert.equal(r.status, 200);
  assert.match(r.json().token, /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(r.headers['access-control-allow-origin'], undefined, 'no CORS: other sites cannot read it');
});

// ---------- Host header (DNS rebinding) ----------
test('requests addressed to another host are refused', async () => {
  for (const host of ['evil.example', 'evil.example:4173', '127.0.0.1.evil.example', 'localhost.evil.example']) {
    assert.equal((await get('/api/session', { Host: host })).status, 421, host);
  }
  // A request with no Host header at all (Node's client always adds one, so use a raw socket).
  const raw = await new Promise((resolve, reject) => {
    const sock = require('net').connect(s.port, '127.0.0.1', () => sock.write('GET /api/session HTTP/1.0\r\n\r\n'));
    let d = '';
    sock.on('data', c => { d += c; });
    sock.on('end', () => resolve(d));
    sock.on('error', reject);
  });
  assert.match(raw, /^HTTP\/1\.\d 421/);
  for (const host of ['localhost:4173', 'localhost:51234', '127.0.0.1', '[::1]:4173']) {
    assert.equal((await get('/api/session', { Host: host })).status, 200, host);
  }
});

test('the codespace forwarded address is accepted when Codespaces tells us its name', async () => {
  const cs = await start(CODESPACE_ENV);
  try {
    assert.equal((await req(cs.port, 'GET', '/api/health', { Host: 'octo-lab-x1-4173.app.github.dev' })).status, 200);
    assert.equal((await req(cs.port, 'GET', '/api/health', { Host: 'other-lab-4173.app.github.dev' })).status, 421);
  } finally { await cs.close(); }
  assert.equal((await get('/api/health', { Host: 'octo-lab-x1-4173.app.github.dev' })).status, 421, 'not without the env vars');
});

test('host and origin rules', () => {
  const trusted = trustedHosts(Object.assign({ DASHBOARD_ALLOWED_HOSTS: 'lab.internal, other.test ' }, CODESPACE_ENV), 4173);
  assert.deepEqual([...trusted].sort(), ['lab.internal', 'octo-lab-x1-4173.app.github.dev', 'other.test']);
  assert.ok(hostAllowed('LAB.internal:8080', trusted));
  assert.ok(!hostAllowed(undefined, trusted));
  assert.ok(originAllowed('https://octo-lab-x1-4173.app.github.dev', trusted));
  assert.ok(!originAllowed('http://octo-lab-x1-4173.app.github.dev', trusted), 'forwarded address only over https');
  assert.ok(!originAllowed('https://octo-lab-x1-4173.app.github.dev:8443', trusted));
  assert.ok(originAllowed('http://localhost:5555', trusted));
  assert.ok(originAllowed('http://[::1]:4173', trusted));
  for (const o of ['null', '', 'https://evil.example', 'https://octo-lab-x1-4173.app.github.dev.evil.example', 'file://', 'chrome-extension://abc']) assert.ok(!originAllowed(o, trusted), o);
});

// ---------- running a check ----------
async function token() { return (await get('/api/session')).json().token; }
const goodHeaders = async (extra = {}) => Object.assign({ Origin: `http://127.0.0.1:${s.port}`, 'Content-Type': 'application/json', 'X-Lab-Token': await token() }, extra);
const postCheck = async (id, headers, body = '{}') => req(s.port, 'POST', `/api/missions/${id}/check`, headers, body);

test('a check needs our Origin, the session token, JSON and a small body', async () => {
  const good = await goodHeaders();
  const without = k => Object.fromEntries(Object.entries(good).filter(([h]) => h !== k));
  assert.equal((await postCheck('06', without('Origin'))).status, 403, 'no Origin');
  assert.equal((await postCheck('06', Object.assign({}, good, { Origin: 'https://evil.example' }))).status, 403, 'foreign Origin');
  assert.equal((await postCheck('06', without('X-Lab-Token'))).status, 403, 'no token');
  assert.equal((await postCheck('06', Object.assign({}, good, { 'X-Lab-Token': 'x'.repeat(43) }))).status, 403, 'wrong token');
  assert.equal((await postCheck('06', Object.assign({}, good, { 'Content-Type': 'text/plain' }))).status, 415, 'form-style content type');
  assert.equal((await postCheck('06', Object.assign({}, good, { 'Content-Type': 'application/x-www-form-urlencoded' }))).status, 415);
  assert.equal((await postCheck('06', good, 'x'.repeat(5000))).status, 413, 'big body');
  assert.equal(s.fake.calls.length, 0, 'nothing was started by any of these');
});

test('only the check route accepts POST, and checks only exist where tickets have one', async () => {
  const good = await goodHeaders();
  assert.equal((await req(s.port, 'POST', '/api/missions', good, '{}')).status, 405);
  assert.equal((await get('/api/missions/06/check')).status, 405);
  assert.equal((await get('/api/missions/06/check')).headers.allow, 'POST');
  assert.equal((await postCheck('00', good)).status, 404);
  assert.equal((await postCheck('99', good)).status, 404);
  assert.ok([404, 405].includes((await req(s.port, 'POST', '/api/missions/06%3Bid/check', good, '{}')).status));
  assert.equal(s.fake.calls.length, 0);
});

test('run a check: 202, one at a time, result saved as progress', async () => {
  const good = await goodHeaders();
  const r = await postCheck('07', good);
  assert.equal(r.status, 202);
  const job = r.json().job;
  assert.equal(job.state, 'running');
  assert.deepEqual(s.fake.calls[0].args, ['scripts/check.sh', '07', '--json']);

  const busy = await postCheck('05', good);
  assert.equal(busy.status, 409);
  assert.equal(busy.json().job.id, job.id);
  assert.equal(s.fake.calls.length, 1);
  assert.equal((await get('/api/jobs/current')).json().job.id, job.id);

  s.fake.calls[0].child.finish({ stdout: resultJSON('07', true, [{ status: 'PASS', label: 'not privileged' }]), stderr: 'Ticket 07 - Harden the Deployment\n' });
  await waitFor(async () => (await get(`/api/jobs/${job.id}`)).json().job.state === 'done');
  const p = (await get('/api/progress')).json();
  assert.equal(p.passing, 1);
  assert.equal(p.tickets['07'].ok, true);
  assert.equal((await postCheck('05', good)).status, 202, 'free again');
  s.fake.calls[s.fake.calls.length - 1].child.finish({ stdout: resultJSON('05', false, [{ status: 'FAIL', label: 'x' }]), code: 1 });
  await waitFor(() => !s.server.runner.busy);
});

// ---------- lab controls and incidents ----------
const postTo = async (p, headers, body = '{}') => req(s.port, 'POST', p, headers, body);
const finishActive = async (opts = { code: 0 }) => {
  const last = s.fake.calls[s.fake.calls.length - 1];
  last.child.finish(opts);
  await waitFor(() => !s.server.runner.busy);
};

test('every action route has the same protections', async () => {
  const good = await goodHeaders();
  const before = s.fake.calls.length;
  for (const p of ['/api/missions/11/incident', '/api/lab/up', '/api/lab/reset']) {
    assert.equal((await postTo(p, Object.assign({}, good, { Origin: 'https://evil.example' }))).status, 403, p + ' origin');
    assert.equal((await postTo(p, Object.assign({}, good, { 'X-Lab-Token': 'nope' }))).status, 403, p + ' token');
    assert.equal((await postTo(p, Object.assign({}, good, { 'Content-Type': 'text/plain' }))).status, 415, p + ' type');
    assert.equal((await postTo(p, Object.assign({}, good, { Host: 'evil.example' }))).status, 421, p + ' host');
    assert.equal((await req(s.port, 'GET', p)).status, 405, p + ' GET');
  }
  assert.equal(s.fake.calls.length, before, 'nothing started');
});

test('incidents: only for tickets that have one', async () => {
  const good = await goodHeaders();
  assert.equal((await postTo('/api/missions/07/incident', good)).status, 404);
  const r = await postTo('/api/missions/11/incident', good);
  assert.equal(r.status, 202);
  assert.deepEqual(s.fake.calls[s.fake.calls.length - 1].args, ['incidents/11-cryptominer.sh']);
  await finishActive();
});

test('reset needs "reset" typed in the request body', async () => {
  const good = await goodHeaders();
  const before = s.fake.calls.length;
  for (const body of ['{}', '{"confirm":"yes"}', '{"confirm":"RESET"}', '{"confirm":true}', '[]', 'not json', '"reset"']) {
    assert.equal((await postTo('/api/lab/reset', good, body)).status, 400, body);
  }
  assert.equal(s.fake.calls.length, before, 'nothing started');
  const r = await postTo('/api/lab/reset', good, '{"confirm":"reset"}');
  assert.equal(r.status, 202);
  assert.deepEqual(s.fake.calls[s.fake.calls.length - 1].args, ['scripts/lab-reset.sh']);
  await finishActive();
});

test('lab up, one job at a time across every action, and live output', async () => {
  const good = await goodHeaders();
  const up = await postTo('/api/lab/up', good);
  assert.equal(up.status, 202);
  const id = up.json().job.id;
  assert.equal((await postCheck('06', good)).status, 409);
  assert.equal((await postTo('/api/missions/02/incident', good)).status, 409);
  assert.equal((await postTo('/api/lab/reset', good, '{"confirm":"reset"}')).status, 409);

  const child = s.fake.calls[s.fake.calls.length - 1].child;
  child.stdout.write('>> Creating kind cluster\n');
  await waitFor(async () => (await get(`/api/jobs/${id}`)).json().job.logLength > 0);
  const len = (await get(`/api/jobs/${id}`)).json().job.logLength;
  child.stdout.write('>> Building image\n');
  await waitFor(async () => (await get(`/api/jobs/${id}`)).json().job.logLength > len);
  const part = (await get(`/api/jobs/${id}?since=${len}`)).json().job;
  assert.equal(part.log, '>> Building image\n');
  assert.equal((await get(`/api/jobs/${id}?since=abc`)).json().job.logOffset, 0);
  await finishActive({ code: 0 });
  assert.equal((await get(`/api/jobs/${id}`)).json().job.state, 'done');
});

test('lab status endpoint', async () => {
  const r = await get('/api/lab/status');
  assert.equal(r.status, 200);
  assert.ok(['running', 'absent', 'tools-missing', 'unknown'].includes(r.json().cluster));
});

// ---------- listening ----------
test('refuses to listen beyond loopback unless asked', () => {
  assert.equal(listenHost({}), '127.0.0.1');
  assert.equal(listenHost({ HOST: '::1' }), '::1');
  assert.throws(() => listenHost({ HOST: '0.0.0.0' }), /Refusing/);
  assert.equal(listenHost({ HOST: '0.0.0.0', DASHBOARD_ALLOW_REMOTE: '1' }), '0.0.0.0');
});
