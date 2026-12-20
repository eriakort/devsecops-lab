// The read-only copy for GitHub Pages, served like Pages does: static files under a sub-path,
// with no security headers, so only the <meta> policy applies.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { build } = require('../../build-static.js');
const { launch, watch } = require('./setup.js');

const PREFIX = '/devsecops-lab/dashboard/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

let browser, server, base, requests;
test.before(async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab-pages-')), 'dashboard');
  build(out, 'octo/devsecops-lab');
  requests = [];
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    requests.push(p);
    const rel = p === PREFIX ? 'index.html' : p.startsWith(PREFIX) ? p.slice(PREFIX.length) : null;
    const file = rel && path.join(out, rel);
    if (!file || !file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}${PREFIX}`;
  browser = await launch();
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(hash = '', viewport = { width: 1280, height: 860 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(base + hash);
  await page.waitForSelector('article.md h2, article.md p');
  return { context, page, problems };
}

test('loads under the Pages sub-path, read-only, with a link to make your own copy', async () => {
  const { context, page, problems } = await open('#/ticket/07');
  assert.equal(await page.innerText('.view h1'), 'The pod can take over the node');
  assert.match(await page.innerText('#hud'), /Read-only copy/);
  assert.equal(await page.getAttribute('#hud a.btn', 'href'), 'https://github.com/octo/devsecops-lab/generate');
  assert.equal(await page.locator('[data-start]').count(), 0, 'no buttons that run anything');
  assert.equal(await page.locator('.mission[data-id="lab"]').count(), 0, 'no lab controls');
  assert.equal(await page.locator('.mission').count(), 16);
  assert.deepEqual(await page.locator('.lvl-head .count').allInnerTexts(), ['1', '2', '2', '2', '4', '1', '2', '1', '1'], 'ticket counts, not check scores');
  assert.match(await page.innerText('.box.check'), /terminal of your codespace/);
  assert.ok(!requests.some(r => r.includes('/api/')), 'never calls the API');
  await context.close();
  assert.deepEqual(problems, [], 'console errors or CSP violations');
});

test('every ticket renders; incidents show their command to copy', async () => {
  const { context, page, problems } = await open('#/ticket/00');
  for (let i = 0; i <= 12; i++) {
    const id = String(i).padStart(2, '0');
    await page.click(`.mission[data-id="${id}"]`);
    await page.waitForFunction(x => location.hash === '#/ticket/' + x && !!document.querySelector('article.md h2, article.md blockquote'), id);
  }
  await page.click('.mission[data-id="11"]');
  await page.waitForSelector('.box.incident');
  assert.equal(await page.innerText('.box.incident code'), './incidents/11-cryptominer.sh');
  await context.close();
  assert.deepEqual(problems, []);
});

test('#/lab and an old "lab" preference fall back to the first ticket', async () => {
  const { context, page, problems } = await open('#/lab');
  await page.waitForFunction(() => location.hash === '#/ticket/00');
  assert.equal(await page.innerText('.view h1'), 'Welcome aboard (orientation)');
  await context.close();
  assert.deepEqual(problems, []);
});

test('the <meta> security policy is enforced: an injected inline script does not run', async () => {
  const { context, page } = await open('#/ticket/01');
  const ran = await page.evaluate(() => new Promise(resolve => {
    window.__ran = false;
    document.addEventListener('securitypolicyviolation', () => resolve(window.__ran ? 'ran' : 'blocked'), { once: true });
    const s = document.createElement('script');
    s.textContent = 'window.__ran = true';
    document.body.appendChild(s);
    setTimeout(() => resolve(window.__ran ? 'ran' : 'no event'), 1000);
  }));
  assert.equal(ran, 'blocked');
  await context.close();
});

test('accessibility: axe WCAG 2.1 AA, desktop and phone', async () => {
  for (const viewport of [{ width: 1280, height: 860 }, { width: 375, height: 760 }]) {
    const { context, page } = await open('#/ticket/02', viewport);
    await page.evaluate(AXE);
    const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    assert.deepEqual(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), [], `${viewport.width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    await context.close();
  }
});
