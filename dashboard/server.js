// Lab dashboard server — tickets, checks, incidents and lab controls.
//
//   node dashboard/server.js          (or ./scripts/dashboard.sh start)
//
// Node's built-in modules only: no npm dependencies, so nothing to install, pin or scan.
//
// Safety rules (dashboard/README.md explains each one):
// - listens on 127.0.0.1 only (Codespaces forwards the port privately to you)
// - only the files in public-files.js are served, read into memory at start-up
// - tickets are looked up by mission id from missions.js, never by a path from the request
// - every request must carry an expected Host header (stops DNS-rebinding attacks)
// - requests that run something (the POST routes in postRoute) also need: an allowed Origin,
//   the per-start session token in X-Lab-Token (stops cross-site requests), a JSON content
//   type and a tiny body; deleting the cluster also needs {"confirm":"reset"} typed by the
//   user. What actually runs is decided by runner.js alone.
// - strict Content-Security-Policy: no inline script, nothing loaded from other sites
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SECTIONS, MISSIONS, byId } = require('./missions.js');
const { STATIC, TICKETS, publicMission } = require('./public-files.js');
const { Runner, planFor } = require('./runner.js');
const { Progress } = require('./progress.js');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const VERSION = 3;
const MAX_BODY = 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' };
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

// No frame-ancestors / X-Frame-Options: the editor's preview panel shows the page in a frame.
// That makes clickjacking possible in principle, so the one destructive action (deleting the
// cluster) needs the word "reset" typed in, which a hidden click cannot do.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-cache',
};

// ---------- which Host / Origin values are ours ----------
// Loopback names on any port (VS Code desktop may forward 4173 to another local port), the
// codespace's own forwarded name, and anything listed in DASHBOARD_ALLOWED_HOSTS.
function trustedHosts(env, port) {
  const names = new Set();
  if (env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
    names.add(`${env.CODESPACE_NAME}-${port}.${env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`.toLowerCase());
  }
  if (env.APP_URL) {
    try {
      const host = new URL(env.APP_URL).hostname.toLowerCase();
      if (host) {
        names.add(host);
        if (host.startsWith('ais-dev-')) names.add('ais-pre-' + host.slice('ais-dev-'.length));
        if (host.startsWith('ais-pre-')) names.add('ais-dev-' + host.slice('ais-pre-'.length));
      }
    } catch (_) { /* ignore malformed APP_URL */ }
  }
  for (const h of String(env.NG_ALLOWED_HOSTS || '').split(',')) if (h.trim()) names.add(h.trim().toLowerCase());
  for (const h of String(env.DASHBOARD_ALLOWED_HOSTS || '').split(',')) if (h.trim()) names.add(h.trim().toLowerCase());
  return names;
}
function hostnameOf(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (!h) return '';
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1); // [::1]:4173
  return h.replace(/:\d+$/, '');
}
const hostAllowed = (hostHeader, trusted) => { const n = hostnameOf(hostHeader); return !!n && (LOOPBACK.has(n) || trusted.has(n)); };
function originAllowed(origin, trusted) {
  let u;
  try { u = new URL(origin); } catch (_) { return false; }
  const n = u.hostname.toLowerCase();
  const name = n.includes(':') && !n.startsWith('[') ? '[' + n + ']' : n;
  if (LOOPBACK.has(name)) return u.protocol === 'http:' || u.protocol === 'https:';
  return u.protocol === 'https:' && trusted.has(name) && (u.port === '' || u.port === '443');
}

// ---------- files, in memory ----------
function loadFiles(root, { watch }) {
  const files = new Map(); // relative path -> { body, type, etag }
  const load = rel => {
    try {
      const body = fs.readFileSync(path.join(root, rel));
      files.set(rel, { body, type: TYPES[path.extname(rel)] || 'application/octet-stream', etag: '"' + crypto.createHash('sha256').update(body).digest('hex').slice(0, 16) + '"' });
    } catch (_) { files.delete(rel); }
  };
  for (const rel of new Set([...Object.values(STATIC), ...TICKETS])) {
    load(rel);
    // Reload on change, so edits to a ticket or the page show up without a restart.
    if (watch) try { fs.watch(path.join(root, rel), { persistent: false }, () => setTimeout(() => load(rel), 50)); } catch (_) { /* a convenience only */ }
  }
  return files;
}

// ---------- responses ----------
function send(req, res, status, type, body, extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': type, 'Content-Length': String(buf.length) }, extra));
  res.end(req.method === 'HEAD' ? undefined : buf);
}
const json = (req, res, status, obj, extra = {}) => send(req, res, status, 'application/json; charset=utf-8', JSON.stringify(obj), Object.assign({ 'Cache-Control': 'no-store' }, extra));
const text = (req, res, status, msg, extra) => send(req, res, status, 'text/plain; charset=utf-8', msg, extra);
const notFound = (req, res) => (req.url.startsWith('/api/') ? json(req, res, 404, { error: 'not found' }) : text(req, res, 404, 'Not found'));

// Reads at most `limit` bytes. A larger body is refused (413); the rest is drained, not kept,
// so the client still gets a proper answer instead of a dropped connection.
function readSmallBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (declared > limit) { req.resume(); return Promise.reject(Object.assign(new Error('body too large'), { status: 413 })); }
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooBig = false;
    const chunks = [];
    req.on('data', c => {
      if (tooBig) return;
      size += c.length;
      if (size > limit) { tooBig = true; reject(Object.assign(new Error('body too large'), { status: 413 })); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!tooBig) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

function sameToken(given, expected) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createServer({ root = DEFAULT_ROOT, watch = false, env = process.env, port = Number(env.PORT) || 4173, runner, progress } = {}) {
  const files = loadFiles(root, { watch });
  const trusted = trustedHosts(env, port);
  const token = crypto.randomBytes(32).toString('base64url'); // new on every start
  progress = progress || new Progress(path.join(root, '.lab', 'progress.json'));
  runner = runner || new Runner({ root });
  const userFinish = runner.onFinish;
  runner.onFinish = job => {
    if (job.action === 'check' && job.result) progress.record(job.mission, job.result, job.endedAt);
    userFinish(job);
  };


  function sendFile(req, res, rel) {
    const f = files.get(rel);
    if (!f) return notFound(req, res);
    if (req.headers['if-none-match'] === f.etag) {
      res.writeHead(304, Object.assign({}, SECURITY_HEADERS, { ETag: f.etag }));
      return res.end();
    }
    return send(req, res, 200, f.type, f.body, { ETag: f.etag });
  }

  // Every request that runs something goes through here. `decide(body)` returns either
  // { action, mission } to start, or { status, error } to refuse.
  async function protectedPost(req, res, decide) {
    // 1. Origin: browsers always send it on a POST from fetch().
    if (!originAllowed(req.headers.origin, trusted)) return json(req, res, 403, { error: 'origin not allowed' });
    // 2. Session token: only a page served by this server can read it (no CORS headers).
    if (!sameToken(req.headers['x-lab-token'], token)) return json(req, res, 403, { error: 'bad or missing session token; reload the page' });
    // 3. JSON only: plain HTML forms cannot send this content type.
    if (!/^application\/json(\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return json(req, res, 415, { error: 'send application/json' });
    let body;
    try {
      const raw = await readSmallBody(req, MAX_BODY);
      body = raw.trim() ? JSON.parse(raw) : {};
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('the body must be a JSON object'), { status: 400 });
    } catch (e) { return json(req, res, e.status || 400, { error: e.status ? e.message : 'invalid JSON' }); }

    const d = decide(body);
    if (d.error) return json(req, res, d.status, { error: d.error });
    const r = runner.start(d.action, d.mission);
    if (r.error === 'not-allowed') return json(req, res, 404, { error: 'not available for this ticket' });
    if (r.error === 'busy') return json(req, res, 409, { error: 'another job is running', job: r.job });
    return json(req, res, 202, { job: r.job });
  }

  // POST routes: path -> decide(body). Nothing else accepts POST.
  function postRoute(pathname) {
    let m;
    if ((m = pathname.match(/^\/api\/missions\/(\d{2})\/check$/))) return () => ({ action: 'check', mission: m[1] });
    if ((m = pathname.match(/^\/api\/missions\/(\d{2})\/incident$/))) return () => ({ action: 'incident', mission: m[1] });
    if (pathname === '/api/lab/up') return () => ({ action: 'lab-up', mission: null });
    // Deleting the cluster must be typed out, not just clicked: a click can be tricked
    // (clickjacking in a frame); typing the word "reset" cannot.
    if (pathname === '/api/lab/reset') return body => (body.confirm === 'reset' ? { action: 'lab-reset', mission: null } : { status: 400, error: 'type "reset" to confirm' });
    if (pathname === '/api/lab/cmd') return body => {
      const plan = planFor('cmd', body.command);
      if (!plan) return { status: 400, error: 'command not allowed (see the terminal page for the allow-list)' };
      return { action: 'cmd', mission: body.command };
    };
    return null;
  }

  async function handle(req, res) {
    // Every request must be addressed to us: a DNS-rebinding page arrives with its own Host.
    if (!hostAllowed(req.headers.host, trusted)) {
      console.warn(`[dashboard] refused Host "${req.headers.host}". If this is your codespace's address, add it to DASHBOARD_ALLOWED_HOSTS.`);
      return text(req, res, 421, 'Misdirected request');
    }

    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (_) { return notFound(req, res); }

    const decide = postRoute(pathname);
    if (decide) {
      if (req.method !== 'POST') return text(req, res, 405, 'Method not allowed', { Allow: 'POST' });
      return protectedPost(req, res, decide);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(req, res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });

    if (pathname === '/api/health') return json(req, res, 200, { ok: true, version: VERSION, mode: 'lab', busy: runner.busy });
    if (pathname === '/api/lab/status') return json(req, res, 200, await runner.labStatus({ fresh: new URL(req.url, 'http://localhost').searchParams.get('fresh') === '1' }));
    if (pathname === '/api/session') return json(req, res, 200, { token });
    if (pathname === '/api/missions') return json(req, res, 200, { version: VERSION, sections: SECTIONS, missions: MISSIONS.map(m => publicMission(m, files.has(m.ticket))) });
    if (pathname === '/api/progress') return json(req, res, 200, progress.get());
    if (pathname === '/api/jobs/current') return json(req, res, 200, { job: runner.current() || runner.latest() });

    const job = pathname.match(/^\/api\/jobs\/([0-9a-f-]{36})$/);
    if (job) {
      // ?since=N: only the output after the first N characters (live output)
      const since = new URL(req.url, 'http://localhost').searchParams.get('since');
      const j = runner.get(job[1], since !== null && /^\d{1,9}$/.test(since) ? Number(since) : undefined);
      return j ? json(req, res, 200, { job: j }) : notFound(req, res);
    }

    const t = pathname.match(/^\/api\/missions\/(\d{2})\/ticket$/);
    if (t) {
      const m = byId(t[1]);
      const f = m && files.get(m.ticket);
      if (!f) return notFound(req, res);
      return json(req, res, 200, { id: m.id, markdown: f.body.toString('utf8') }, { 'Cache-Control': 'no-cache' });
    }

    if (Object.prototype.hasOwnProperty.call(STATIC, pathname)) return sendFile(req, res, STATIC[pathname]);
    return notFound(req, res);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => { console.error(e); if (!res.headersSent) json(req, res, 500, { error: 'internal error' }); });
  });
  server.runner = runner;
  server.progress = progress;
  return server;
}

// Only loopback addresses unless DASHBOARD_ALLOW_REMOTE=1 is set on purpose.
function listenHost(env = process.env) {
  const host = env.HOST || '127.0.0.1';
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
  if (!loopback && env.DASHBOARD_ALLOW_REMOTE !== '1') throw new Error(`Refusing to listen on ${host}: the dashboard is for this codespace only. Use 127.0.0.1 (Codespaces forwards it privately).`);
  if (!loopback) console.warn(`WARNING: listening on ${host} (DASHBOARD_ALLOW_REMOTE=1). Anyone who can reach this port can run the lab's scripts on this machine. Never make the port public.`);
  return host;
}

if (require.main === module) {
  const host = listenHost();
  const port = Number(process.env.PORT) || 4173;
  createServer({ watch: true, port }).listen(port, host, () => console.log(`Lab dashboard on http://${host}:${port}`));
}

module.exports = { createServer, listenHost, trustedHosts, hostAllowed, originAllowed, SECURITY_HEADERS };
