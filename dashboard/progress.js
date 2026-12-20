// Check results, saved in .lab/progress.json (git-ignored, kept across codespace rebuilds
// because it lives in /workspaces). Re-running a check is always the source of truth: this
// file only remembers the latest result per ticket.
'use strict';

const fs = require('fs');
const path = require('path');
const { MISSIONS } = require('./missions.js');

const VERSION = 1;
const IDS = new Set(MISSIONS.filter(m => m.check).map(m => m.id));

function clean(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.ok !== 'boolean') return null;
  const results = Array.isArray(entry.results) ? entry.results
    .filter(r => r && ['PASS', 'FAIL', 'WARN'].includes(r.status) && typeof r.label === 'string')
    .map(r => ({ status: r.status, label: r.label.slice(0, 500) })) : [];
  return { ok: entry.ok, failed: Number(entry.failed) || 0, results, at: typeof entry.at === 'string' ? entry.at : null };
}

class Progress {
  constructor(file) {
    this.file = file;
    this.tickets = {};
    this.load();
  }

  load() {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (_) { return; } // missing or broken: start empty
    if (!raw || raw.version !== VERSION || typeof raw.tickets !== 'object') return;
    for (const [id, entry] of Object.entries(raw.tickets)) {
      const e = IDS.has(id) && clean(entry);
      if (e) this.tickets[id] = e;
    }
  }

  // result: the parsed check result from the runner
  record(id, result, at = new Date().toISOString()) {
    if (!IDS.has(id) || !result) return;
    this.tickets[id] = clean(Object.assign({}, result, { at }));
    this.save();
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, tickets: this.tickets }, null, 2) + '\n');
    fs.renameSync(tmp, this.file); // atomic: a crash never leaves half a file
  }

  get() {
    const passing = Object.values(this.tickets).filter(t => t.ok).length;
    return { version: VERSION, checkable: IDS.size, passing, tickets: this.tickets };
  }
}

module.exports = { Progress };
