#!/usr/bin/env node
// Builds the READ-ONLY copy of the dashboard for GitHub Pages.
//
//   node dashboard/build-static.js <output-dir> [owner/repo]
//
// The copy is the same page (index.html, app.js, style.css, markdown-lite.js) plus the data
// the server would send, as static files:
//   data/missions.json        what GET /api/missions returns
//   data/tickets/<id>.json    what GET /api/missions/<id>/ticket returns
// A <meta name="lab-mode" content="static"> tag tells app.js to read these files and to show
// no buttons that run anything: on Pages there is no server, and nothing can run.
//
// GitHub Pages cannot send custom HTTP headers, so the server's Content-Security-Policy and
// Referrer-Policy are added as <meta> tags instead (same policy, minus what <meta> cannot
// carry, which the server does not use anyway).
'use strict';

const fs = require('fs');
const path = require('path');
const { SECTIONS, MISSIONS } = require('./missions.js');
const { publicMission } = require('./public-files.js');
const { SECURITY_HEADERS } = require('./server.js');

const ROOT = path.resolve(__dirname, '..');
const PAGE_FILES = ['app.js', 'style.css', 'markdown-lite.js', 'favicon.svg'];
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function staticIndex(html, repo) {
  const marker = '<meta charset="utf-8">';
  if (!html.includes(marker)) throw new Error('dashboard/index.html has no <meta charset="utf-8"> to add the static tags after');
  const tags = [
    `<meta http-equiv="Content-Security-Policy" content="${escAttr(SECURITY_HEADERS['Content-Security-Policy'])}">`,
    `<meta name="referrer" content="${escAttr(SECURITY_HEADERS['Referrer-Policy'])}">`,
    '<meta name="lab-mode" content="static">',
    repo ? `<meta name="lab-repo" content="${escAttr(repo)}">` : '',
  ].filter(Boolean).join('\n');
  return html.replace(marker, marker + '\n' + tags);
}

// The output directory is deleted and recreated, so it must never be the repository, a folder
// above it, or a filesystem root. Pure check, no side effects (unit-tested on its own).
function safeOutDir(outDir) {
  const out = path.resolve(outDir);
  if (out === path.parse(out).root || out === ROOT || ROOT.startsWith(out + path.sep)) {
    throw new Error(`refusing to build into ${out}: it is the repository, a folder above it, or a filesystem root`);
  }
  return out;
}

function build(outDir, repo = '') {
  if (!outDir) throw new Error('usage: node dashboard/build-static.js <output-dir> [owner/repo]');
  if (repo && !REPO_RE.test(repo)) throw new Error(`not an owner/repo name: ${repo}`);
  const out = safeOutDir(outDir);

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'data', 'tickets'), { recursive: true });

  fs.writeFileSync(path.join(out, 'index.html'), staticIndex(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), repo));
  for (const f of PAGE_FILES) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));

  // Visual assets (diagrams / short animations) for the Key points panel.
  const visualsDir = path.join(__dirname, 'visuals');
  if (fs.existsSync(visualsDir)) {
    fs.mkdirSync(path.join(out, 'visuals'), { recursive: true });
    for (const name of fs.readdirSync(visualsDir)) {
      fs.copyFileSync(path.join(visualsDir, name), path.join(out, 'visuals', name));
    }
  }

  const missions = MISSIONS.map(m => publicMission(m, fs.existsSync(path.join(ROOT, m.ticket))));
  fs.writeFileSync(path.join(out, 'data', 'missions.json'), JSON.stringify({ version: 'static', sections: SECTIONS, missions }) + '\n');
  for (const m of MISSIONS) {
    const markdown = fs.readFileSync(path.join(ROOT, m.ticket), 'utf8');
    fs.writeFileSync(path.join(out, 'data', 'tickets', m.id + '.json'), JSON.stringify({ id: m.id, markdown }) + '\n');
  }
  return { out, files: 6 + MISSIONS.length };
}

if (require.main === module) {
  try {
    const { out, files } = build(process.argv[2], process.argv[3] || process.env.GITHUB_REPOSITORY || '');
    console.log(`Read-only dashboard: ${files} files in ${out}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { build, staticIndex, safeOutDir };
