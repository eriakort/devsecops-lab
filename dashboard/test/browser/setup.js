// Shared setup for the browser tests: the REAL dashboard server and page, with a fake process
// starter, so a test decides exactly what a "check" prints and when it ends. Nothing real runs.
//
// Browser: Playwright's Chromium (`npx playwright install chromium`), or any Chrome given in
// PLAYWRIGHT_CHROMIUM_EXECUTABLE.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { createServer } = require('../../server.js');
const { Runner } = require('../../runner.js');
const { Progress } = require('../../progress.js');
const { fakeSpawn, resultJSON, waitFor } = require('../helpers.js');

const ROOT = path.resolve(__dirname, '..', '..', '..');

// Fake `kind` / `kubectl` for the lab status line; tests change `lab.cluster` / `lab.pods`.
function fakeLab() {
  const lab = { cluster: 'absent', pods: '' };
  const execFileImpl = (cmd, args, opts, cb) => setImmediate(() => {
    if (cmd === 'kind') return cb(null, lab.cluster === 'running' ? 'lab\n' : 'No kind clusters found.\n', '');
    if (cmd === 'kubectl') return cb(null, lab.pods, '');
    cb(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }), '', '');
  });
  return { lab, execFileImpl };
}

async function startDashboard() {
  const fake = fakeSpawn();
  const { lab, execFileImpl } = fakeLab();
  const runner = new Runner({ root: ROOT, spawnImpl: fake.spawnImpl, execFileImpl });
  const progress = new Progress(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab-ui-')), 'progress.json'));
  const server = createServer({ root: ROOT, env: {}, port: 4173, runner, progress });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const last = () => fake.calls[fake.calls.length - 1];
  return {
    url, fake, lab, runner, last,
    // finish the job that is running now
    finish: async opts => { last().child.finish(opts); await waitFor(() => !runner.busy); },
    close: () => new Promise(r => server.close(r)),
  };
}

function launch() {
  return chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: process.env.CI ? [] : ['--no-sandbox'],
  });
}

// Collects console errors, page errors and Content-Security-Policy violations.
function watch(page) {
  const problems = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
  return problems;
}

module.exports = { ROOT, startDashboard, launch, watch, resultJSON, waitFor };
