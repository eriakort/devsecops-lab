'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createServer, listenHost } = require('../server.js');

let server, port;
test.before(() => new Promise(resolve => {
  server = createServer();
  server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(); });
}));
test.after(() => new Promise(resolve => server.close(resolve)));

// Raw request, so paths like /../ are sent exactly as written (fetch would normalise them).
function req(method, rawPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: rawPath, headers }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    r.on('error', reject);
    r.end();
  });
}

test('serves the page with a strict CSP', async () => {
  const r = await req('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/html/);
  assert.match(r.headers['content-security-policy'], /default-src 'none'; script-src 'self'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.match(r.body, /DevSecOps Lab/);
  assert.ok(!/<script>(?!<\/script>)/.test(r.body) && !/\sstyle="/.test(r.body), 'no inline script or style in the page');
});

test('every static file is served', async () => {
  for (const p of ['/index.html', '/style.css', '/app.js', '/markdown-lite.js', '/favicon.svg']) assert.equal((await req('GET', p)).status, 200, p);
});

test('missions API lists all 13 tickets with commands', async () => {
  const r = await req('GET', '/api/missions');
  const d = JSON.parse(r.body);
  assert.equal(d.missions.length, 13);
  assert.ok(d.missions.every(m => m.available));
  assert.deepEqual(d.missions.find(m => m.id === '07').check, { command: './scripts/check.sh 07' });
  assert.deepEqual(d.missions.find(m => m.id === '11').incident, { command: './incidents/11-cryptominer.sh', verb: 'Start the simulation' });
  assert.ok(!JSON.stringify(d).includes('tickets/'), 'file paths stay on the server');
});

test('ticket text by mission id', async () => {
  const r = await req('GET', '/api/missions/07/ticket');
  assert.equal(r.status, 200);
  assert.match(JSON.parse(r.body).markdown, /^# Ticket 07:/);
  assert.equal((await req('GET', '/api/missions/99/ticket')).status, 404);
});

test('nothing outside the allow-list is reachable', async () => {
  for (const p of ['/../README.md', '/%2e%2e/README.md', '/..%2fREADME.md', '/README.md', '/app/config.py', '/dashboard/server.js',
    '/tickets/07-harden-deployment.md', '/api/missions/..%2F..%2FREADME/ticket', '/api/missions/07/../../../README.md', '//etc/passwd', '/.git/config']) {
    const r = await req('GET', p);
    assert.equal(r.status, 404, p);
    assert.ok(!/ShopFast|\[core\]|root:/.test(r.body), `${p} leaked content`);
  }
});

test('read-only: only GET and HEAD', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await req(method, '/api/missions');
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.allow, 'GET, HEAD');
  }
  const head = await req('HEAD', '/');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('ETag revalidation', async () => {
  const first = await req('GET', '/app.js');
  const again = await req('GET', '/app.js', { 'If-None-Match': first.headers.etag });
  assert.equal(again.status, 304);
});

test('refuses to listen beyond loopback unless asked', () => {
  assert.equal(listenHost({}), '127.0.0.1');
  assert.equal(listenHost({ HOST: '::1' }), '::1');
  assert.throws(() => listenHost({ HOST: '0.0.0.0' }), /Refusing/);
  assert.equal(listenHost({ HOST: '0.0.0.0', DASHBOARD_ALLOW_REMOTE: '1' }), '0.0.0.0');
});
