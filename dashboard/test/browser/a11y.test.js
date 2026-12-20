// Accessibility: axe-core WCAG 2.1 A/AA rules on every kind of page and state, plus keyboard
// and visible-focus checks (as in the-last-sysadmin's test-accessibility-axe.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { startDashboard, launch, watch, resultJSON, waitFor } = require('./setup.js');

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let browser;
const live = [];
test.before(async () => { browser = await launch(); });
test.afterEach(async () => { while (live.length) await live.pop().close().catch(() => {}); });
test.after(() => browser && browser.close());

async function open(hash, viewport = { width: 1280, height: 860 }) {
  const lab = await startDashboard();
  live.push(lab);
  const context = await browser.newContext({ viewport });
  live.push(context);
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(lab.url + '/' + hash);
  await page.waitForSelector('.view .inner h1');
  return { lab, page, problems };
}

// Runs axe in the page. page.evaluate is not subject to the page's CSP, so the strict
// script-src 'self' policy stays exactly as users get it.
async function axe(page, label) {
  await page.evaluate(AXE);
  const r = await page.evaluate(tags => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), TAGS);
  const report = r.violations.map(v => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' — ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')).join('\n    ')}`);
  assert.deepEqual(report, [], `${label}: axe found problems`);
}

test('ticket page with hints open', async () => {
  const { page, problems } = await open('#/ticket/07');
  await page.locator('article.md details summary').first().click();
  await axe(page, 'ticket 07');
  assert.deepEqual(problems, []);
});

test('ticket with an incident, a running job and live output', async () => {
  const { page, lab } = await open('#/ticket/02');
  await page.click('button[data-start="incident"]');
  await waitFor(() => lab.fake.calls.length === 1);
  lab.last().child.stdout.write('INCIDENT STARTED.\n' + 'x'.repeat(300) + '\n');
  await page.waitForFunction(() => /INCIDENT STARTED/.test(((document.querySelector('pre[data-log]') || {}).textContent || '')));
  await axe(page, 'ticket 02, running');
  await lab.finish({ code: 0 });
});

test('check results: passing and failing items, output', async () => {
  const { page, lab } = await open('#/ticket/05');
  await page.click('button[data-start="check"]');
  await waitFor(() => lab.fake.calls.length === 1);
  await lab.finish({ stdout: resultJSON('05', false, [{ status: 'PASS', label: 'functional tests still pass' }, { status: 'FAIL', label: 'SQL injection fixed' }, { status: 'WARN', label: 'semgrep not installed' }]), stderr: 'Ticket 05\n'.repeat(40) });
  await page.waitForSelector('.res-state.fail');
  await page.locator('.box.result details.log summary').click();
  await axe(page, 'ticket 05 results');
});

test('lab page: running cluster, typed confirmation, job output', async () => {
  const { page, lab } = await open('#/lab');
  lab.lab.cluster = 'running';
  lab.lab.pods = 'shopfast shopfast-1 1/1 Running 0 1m\nshopfast payments-1 0/1 Pending 0 1m\n';
  await page.waitForTimeout(1100); // Refresh may reuse a status under 1 s old (the page just loaded one)
  await page.click('button[data-refresh]');
  await page.waitForFunction(() => /not ready/.test(((document.querySelector('.tk-line') || {}).textContent || '')));
  await page.click('button[data-start="lab-up"]');
  await waitFor(() => lab.fake.calls.length === 1);
  lab.last().child.stdout.write('>> Building image\n'.repeat(60));
  await page.waitForFunction(() => /Building image/.test(((document.querySelector('pre[data-log]') || {}).textContent || '')));
  await page.fill('#resetConfirm', 'res');
  await axe(page, 'lab page');
  await lab.finish({ code: 0 });
});

test('phone width and 200 % zoom (640 px wide)', async () => {
  for (const [hash, width] of [['#/ticket/09', 375], ['#/lab', 375], ['#/ticket/04', 640]]) {
    const { page } = await open(hash, { width, height: 800 });
    await axe(page, `${hash} at ${width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${hash} overflows at ${width}px`);
  }
});

test('keyboard: every control can be reached with Tab and shows a visible focus ring', async () => {
  const { page } = await open('#/ticket/05');
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || cs.boxShadow !== 'none';
      return { key: el.dataset.start ? 'start:' + el.dataset.start : el.classList.contains('mission') ? 'mission:' + el.dataset.id : el.dataset.copy ? 'copy' : el.tagName.toLowerCase() + (el.className ? '.' + el.className : ''), ring };
    });
    if (!f) continue;
    assert.ok(f.ring, `no visible focus ring on ${f.key}`);
    seen.add(f.key);
  }
  for (const k of ['mission:lab', 'mission:00', 'mission:12', 'start:check', 'copy']) assert.ok(seen.has(k), `Tab never reached ${k} (saw ${[...seen].join(', ')})`);
});

test('scrollable output and code blocks can be reached and scrolled with the keyboard', async () => {
  const { page, lab } = await open('#/ticket/04');
  await page.click('button[data-start="check"]');
  await waitFor(() => lab.fake.calls.length === 1);
  lab.last().child.stderr.write('a very long line of build output '.repeat(20) + '\n' + 'line\n'.repeat(80));
  await page.waitForFunction(() => { const p = document.querySelector('pre[data-log]'); return !!p && p.scrollHeight > p.clientHeight; });
  assert.equal(await page.getAttribute('pre[data-log]', 'tabindex'), '0');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('article.md pre')].every(p => p.tabIndex === 0)));
  await lab.finish({ stdout: resultJSON('04', true, []) });
});
