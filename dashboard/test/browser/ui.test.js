// Browser tests: the real page against the real server (with a fake process starter).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startDashboard, launch, watch, resultJSON, waitFor } = require('./setup.js');

let browser;
const live = []; // servers and browser contexts to close after each test, even a failing one
test.before(async () => { browser = await launch(); });
test.afterEach(async () => {
  while (live.length) { const r = live.pop(); await r.close().catch(() => {}); }
});
test.after(() => browser && browser.close());

async function fresh(viewport) {
  const lab = await startDashboard();
  live.push(lab);
  const context = await browser.newContext(viewport ? { viewport } : {});
  live.push(context);
  return { lab, context };
}

// A fresh server and page for every test, so results and jobs never leak between tests.
async function open(hash = '', viewport = { width: 1280, height: 860 }) {
  const { lab, context } = await fresh(viewport);
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(lab.url + '/' + hash);
  await page.waitForSelector('.view .inner h1');
  return { lab, page, context, problems, done: async () => { assert.deepEqual(problems, [], 'console errors, page errors or CSP violations'); } };
}

test('lists the lab entry and all 16 tickets, grouped by section', async () => {
  const t = await open();
  assert.equal(await t.page.locator('.mission[data-id="lab"]').count(), 1);
  assert.equal(await t.page.locator('.mission:not([data-id="lab"])').count(), 16);
  assert.deepEqual(await t.page.locator('.lvl-head .eyebrow').allInnerTexts(),
    ['ORIENTATION', 'SECRETS', 'DEPENDENCIES & IMAGE', 'CODE & PIPELINE', 'KUBERNETES HARDENING', 'RUNTIME INCIDENT', 'SUPPLY CHAIN UNDER ATTACK (2026)', 'VULNERABILITY RESPONSE', 'CAPSTONE']);
  await t.done();
});

test('opening a ticket: URL, title, sender, priority, commands and hints', async () => {
  const t = await open();
  await t.page.click('.mission[data-id="07"]');
  await t.page.waitForFunction(() => location.hash === '#/ticket/07');
  assert.equal(await t.page.innerText('.view h1'), 'The pod can take over the node');
  assert.match(await t.page.innerText('.tk-line'), /Platform team[\s\S]*Critical/);
  assert.equal(await t.page.innerText('.box.check code'), './scripts/check.sh 07');
  assert.equal(await t.page.getAttribute('.mission[data-id="07"]', 'aria-current'), 'true');
  const hint = t.page.locator('article.md details').first();
  assert.equal(await hint.evaluate(d => d.open), false);
  await hint.locator('summary').click();
  assert.equal(await hint.evaluate(d => d.open), true);
  assert.equal(await t.page.title(), '07 · The pod can take over the node · DevSecOps Lab');
  await t.done();
});

test('deep links and hash navigation; the title shows before the ticket text arrives', async () => {
  const t = await open('#/ticket/09');
  assert.equal(await t.page.innerText('.view h1'), 'Everything can talk to everything');
  await t.page.evaluate(() => { location.hash = '#/lab'; });
  await t.page.waitForSelector('button[data-start="lab-up"]');
  await t.page.route('**/api/missions/03/ticket', async r => { await new Promise(x => setTimeout(x, 400)); await r.continue(); }); // a slow answer
  await t.page.evaluate(() => { location.hash = '#/ticket/03'; });
  await t.page.waitForFunction(() => document.querySelector('.view h1') && document.querySelector('.view h1').textContent === 'Our dependencies are ancient');
  assert.match(await t.page.innerText('article.md'), /Loading the ticket/);
  await t.page.waitForSelector('article.md h2');
  await t.done();
});

test('keyboard: arrows move through the list, Enter opens, focus moves to the ticket', async () => {
  const t = await open('#/ticket/00');
  await t.page.focus('.mission[data-id="lab"]');
  await t.page.keyboard.press('ArrowDown');
  await t.page.keyboard.press('ArrowDown');
  assert.equal(await t.page.evaluate(() => document.activeElement.dataset.id), '01');
  await t.page.keyboard.press('Enter');
  await t.page.waitForFunction(() => location.hash === '#/ticket/01');
  assert.equal(await t.page.evaluate(() => document.activeElement.id), 'brief', 'focus moves at once, before the text loads');
  await t.done();
});

test('Copy puts the exact command on the clipboard', async () => {
  const t = await open('#/ticket/04');
  await t.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: t.lab.url });
  await t.page.click('.box.check button[data-copy]');
  assert.equal(await t.page.evaluate(() => navigator.clipboard.readText()), './scripts/check.sh 04');
  assert.equal(await t.page.innerText('.box.check button[data-copy]'), 'Copied');
  await t.done();
});

test('Run check: live output, busy lock everywhere, result, ✗ in the list, kept after reload', async () => {
  const t = await open('#/ticket/05');
  const { page, lab } = t;
  await page.click('button[data-start="check"]');
  await waitFor(() => lab.fake.calls.length === 1);
  assert.deepEqual(lab.last().args, ['scripts/check.sh', '05', '--json']);
  await page.waitForSelector('.res-state.run');
  assert.match(await page.innerText('.box.check .run-row button'), /Running/);
  assert.equal(await page.innerText('.mission[data-id="05"] .st'), '●');
  assert.match(await page.innerText('#hud'), /Running \.\/scripts\/check\.sh 05/);

  lab.last().child.stderr.write('Ticket 05 - Vulnerabilities in the code\n');
  await page.waitForFunction(() => /Ticket 05/.test(((document.querySelector('pre[data-log]') || {}).textContent || '')));

  // every other start button waits while a job runs
  await page.click('.mission[data-id="06"]');
  await page.waitForSelector('.box.check');
  assert.match(await page.innerText('.box.check .run-row button'), /Wait: \.\/scripts\/check\.sh 05 is running/);
  assert.ok(await page.isDisabled('.box.check .run-row button'));
  await page.click('.mission[data-id="lab"]');
  await page.waitForSelector('.box.check .run-row button');
  assert.ok(await page.isDisabled('.box.check .run-row button'));

  await page.click('.mission[data-id="05"]');
  await lab.finish({ stdout: resultJSON('05', false, [{ status: 'PASS', label: 'functional tests still pass' }, { status: 'FAIL', label: 'SQL injection fixed' }]), code: 1 });
  await page.waitForSelector('.res-state.fail');
  assert.equal(await page.innerText('.res-state.fail'), '1 failing');
  assert.deepEqual(await page.locator('.results li').allTextContents(), ['✓functional tests still pass', '✗SQL injection fixed']);
  assert.equal(await page.innerText('.mission[data-id="05"] .st'), '✗');
  assert.match(await page.innerText('#hud'), /0 \/ 14 checks passing/);

  await page.reload();
  await page.waitForSelector('.mission[data-id="05"] .st');
  assert.equal(await page.innerText('.mission[data-id="05"] .st'), '✗');
  assert.equal(await page.innerText('.res-state.fail'), '1 failing');
  await t.done();
});

test('a passing check: ✓, section count and score go up', async () => {
  const t = await open('#/ticket/07');
  await t.page.click('button[data-start="check"]');
  await waitFor(() => t.lab.fake.calls.length === 1);
  await t.lab.finish({ stdout: resultJSON('07', true, [{ status: 'PASS', label: 'not privileged' }]) });
  await t.page.waitForSelector('.res-state.pass');
  assert.equal(await t.page.innerText('.mission[data-id="07"] .st'), '✓');
  assert.match(await t.page.innerText('#hud'), /1 \/ 14 checks passing/);
  const k8s = t.page.locator('.lvl', { has: t.page.locator('.eyebrow', { hasText: 'Kubernetes hardening' }) });
  assert.equal(await k8s.locator('.lvl-head .count').innerText(), '1/4');
  await t.done();
});

test('incident button runs the ticket\'s script and shows a failure with its output', async () => {
  const t = await open('#/ticket/11');
  await t.page.click('button[data-start="incident"]');
  await waitFor(() => t.lab.fake.calls.length === 1);
  assert.deepEqual(t.lab.last().args, ['incidents/11-cryptominer.sh']);
  await t.lab.finish({ stderr: 'error: The connection to the server localhost:8080 was refused\n', code: 1 });
  await t.page.waitForSelector('.res-state.fail');
  assert.match(await t.page.innerText('.box.result'), /Failed[\s\S]*exit status 1[\s\S]*connection to the server/);
  await t.done();
});

test('lab page: status, live lab-up output, and a reset that must be typed', async () => {
  const t = await open('#/lab');
  const { page, lab } = t;
  assert.match(await page.innerText('.tk-line'), /No cluster yet/);
  assert.equal(await page.innerText('button[data-start="lab-up"]'), 'Start the lab');

  await page.click('button[data-start="lab-up"]');
  await waitFor(() => lab.fake.calls.length === 1);
  assert.deepEqual(lab.last().args, ['scripts/lab-up.sh']);
  await page.fill('#resetConfirm', 'res'); // typing while output streams in
  lab.last().child.stdout.write(">> Creating kind cluster 'lab'\n");
  await page.waitForFunction(() => /Creating kind cluster/.test(((document.querySelector('pre[data-log]') || {}).textContent || '')));
  lab.last().child.stdout.write('>> Building image\n');
  await page.waitForFunction(() => /Building image/.test(((document.querySelector('pre[data-log]') || {}).textContent || '')));
  assert.equal(await page.inputValue('#resetConfirm'), 'res', 'live output must not wipe what is being typed');

  lab.lab.cluster = 'running';
  lab.lab.pods = 'shopfast shopfast-1 1/1 Running 0 1m\nshopfast payments-1 1/1 Running 0 1m\n';
  await lab.finish({ code: 0 });
  await page.waitForSelector('.res-state.pass');
  await page.waitForFunction(() => /Cluster running\s*· 2 pods, all ready/.test(((document.querySelector('.tk-line') || {}).textContent || '')));
  assert.equal(await page.innerText('button[data-start="lab-up"]'), 'Rebuild & redeploy');

  for (const v of ['', 'res', 'RESET', 'reset please']) {
    await page.fill('#resetConfirm', v);
    assert.ok(await page.isDisabled('button[data-start="lab-reset"]'), `"${v}" must not enable reset`);
  }
  await page.fill('#resetConfirm', 'reset');
  assert.ok(!(await page.isDisabled('button[data-start="lab-reset"]')));
  await page.press('#resetConfirm', 'Enter');
  await waitFor(() => lab.fake.calls.length === 2);
  assert.deepEqual(lab.last().args, ['scripts/lab-reset.sh']);
  lab.lab.cluster = 'absent';
  await lab.finish({ code: 0 });
  await page.waitForFunction(() => /No cluster yet/.test(((document.querySelector('.tk-line') || {}).textContent || '')));
  assert.equal(await page.inputValue('#resetConfirm'), '', 'the confirmation is cleared after use');
  await t.done();
});

test('a job started elsewhere shows up on load and keeps updating', async () => {
  const { lab, context } = await fresh();
  lab.runner.start('check', '03'); // e.g. started from another browser tab
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(lab.url + '/#/ticket/03');
  await page.waitForSelector('.res-state.run');
  assert.equal(await page.innerText('.mission[data-id="03"] .st'), '●');
  await lab.finish({ stdout: resultJSON('03', true, [{ status: 'PASS', label: 'trivy clean' }]) });
  await page.waitForSelector('.res-state.pass');
  assert.deepEqual(problems, []);
});

test('a broken server answer shows a clear error instead of a blank page', async () => {
  const { lab, context } = await fresh();
  const page = await context.newPage();
  await page.route('**/api/missions', r => r.fulfill({ status: 500, body: 'boom' }));
  await page.goto(lab.url + '/');
  await page.waitForSelector('#list .error');
  assert.match(await page.innerText('#list .error'), /dashboard\.sh status/);
});

test('phone width: nothing wider than the screen', async () => {
  for (const hash of ['#/ticket/05', '#/ticket/11', '#/lab']) {
    const t = await open(hash, { width: 375, height: 760 });
    assert.equal(await t.page.evaluate(() => document.documentElement.scrollWidth), 375, hash);
    await t.done();
  }
});
