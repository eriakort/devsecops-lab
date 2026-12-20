// Lab dashboard server — phase 1: READ-ONLY.
//
//   node dashboard/server.js          (or ./scripts/dashboard.sh start)
//
// Node's built-in http module only: no npm dependencies, so nothing to install, pin or scan.
// What it does: serves the dashboard page and the ticket text. What it does not do (yet):
// run anything. Phase 2 adds checks through a separate runner with a fixed allow-list.
//
// Safety rules, kept from the start:
// - listens on 127.0.0.1 only (Codespaces forwards the port privately to you)
// - GET/HEAD only; every other method gets 405
// - only the files in public-files.js are served, read into memory at start-up, so a
//   request never touches the file system and "../" tricks have nothing to reach
// - tickets are looked up by mission id from missions.js, never by a path from the request
// - strict Content-Security-Policy: no inline script, nothing loaded from other sites
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SECTIONS, MISSIONS, byId } = require('./missions.js');
const { STATIC, TICKETS } = require('./public-files.js');

const ROOT = path.resolve(__dirname, '..');
const VERSION = 1;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8' };

// No frame-ancestors / X-Frame-Options yet: the editor's preview panel shows the page in a
// frame. Phase 2 (when buttons start running things) must decide how to handle framing.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-cache',
};

// ---------- files, in memory ----------
const FILES = new Map(); // relative path -> { body, type, etag }
function load(rel) {
  try {
    const body = fs.readFileSync(path.join(ROOT, rel));
    FILES.set(rel, { body, type: TYPES[path.extname(rel)] || 'application/octet-stream', etag: '"' + crypto.createHash('sha256').update(body).digest('hex').slice(0, 16) + '"' });
  } catch (_) {
    FILES.delete(rel);
  }
}
function loadAll({ watch }) {
  const all = [...new Set([...Object.values(STATIC), ...TICKETS])];
  for (const rel of all) {
    load(rel);
    // Reload on change, so edits to a ticket or the page show up without a restart.
    if (watch) try { fs.watch(path.join(ROOT, rel), { persistent: false }, () => setTimeout(() => load(rel), 50)); } catch (_) { /* a convenience only */ }
  }
}

// ---------- responses ----------
function send(req, res, status, type, body, extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': type, 'Content-Length': String(buf.length) }, extra));
  res.end(req.method === 'HEAD' ? undefined : buf);
}
const json = (req, res, status, obj) => send(req, res, status, 'application/json; charset=utf-8', JSON.stringify(obj));
const notFound = (req, res) => (req.url.startsWith('/api/') ? json(req, res, 404, { error: 'not found' }) : send(req, res, 404, 'text/plain; charset=utf-8', 'Not found'));

function sendFile(req, res, rel) {
  const f = FILES.get(rel);
  if (!f) return notFound(req, res);
  if (req.headers['if-none-match'] === f.etag) {
    res.writeHead(304, Object.assign({}, SECURITY_HEADERS, { ETag: f.etag }));
    return res.end();
  }
  return send(req, res, 200, f.type, f.body, { ETag: f.etag });
}

// What the browser gets for each mission (the data file stays the source of truth).
const publicMission = m => ({
  id: m.id, section: m.section, kind: m.kind, title: m.title, from: m.from, priority: m.priority, tools: m.tools,
  check: m.check ? { command: './scripts/check.sh ' + m.check } : null,
  incident: m.incident ? { command: './' + m.incident.script, verb: m.incident.verb } : null,
  available: FILES.has(m.ticket),
});

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'text/plain; charset=utf-8', 'Method not allowed', { Allow: 'GET, HEAD' });

  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (_) { return notFound(req, res); }

  if (pathname === '/api/health') return json(req, res, 200, { ok: true, version: VERSION, mode: 'read-only' });
  if (pathname === '/api/missions') return json(req, res, 200, { version: VERSION, sections: SECTIONS, missions: MISSIONS.map(publicMission) });

  const t = pathname.match(/^\/api\/missions\/(\d{2})\/ticket$/);
  if (t) {
    const m = byId(t[1]);
    const f = m && FILES.get(m.ticket);
    if (!f) return notFound(req, res);
    return json(req, res, 200, { id: m.id, markdown: f.body.toString('utf8') });
  }

  if (Object.prototype.hasOwnProperty.call(STATIC, pathname)) return sendFile(req, res, STATIC[pathname]);
  return notFound(req, res);
}

function createServer({ watch = false } = {}) {
  loadAll({ watch });
  return http.createServer((req, res) => {
    try { handle(req, res); } catch (e) { console.error(e); if (!res.headersSent) json(req, res, 500, { error: 'internal error' }); }
  });
}

// Only loopback addresses unless DASHBOARD_ALLOW_REMOTE=1 is set on purpose.
function listenHost(env = process.env) {
  const host = env.HOST || '127.0.0.1';
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
  if (!loopback && env.DASHBOARD_ALLOW_REMOTE !== '1') throw new Error(`Refusing to listen on ${host}: the dashboard is for this codespace only. Use 127.0.0.1 (Codespaces forwards it privately).`);
  return host;
}

if (require.main === module) {
  const host = listenHost();
  const port = Number(process.env.PORT) || 4173;
  createServer({ watch: true }).listen(port, host, () => console.log(`Lab dashboard (read-only) on http://${host}:${port}`));
}

module.exports = { createServer, listenHost, SECURITY_HEADERS };
