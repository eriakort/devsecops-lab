// missions.js must match the tickets and scripts it points to, so it cannot silently drift.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { SECTIONS, MISSIONS, byId } = require('../missions.js');
const { splitTicket } = require('../markdown-lite.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const checkSh = read('scripts/check.sh');
const plainPriority = p => p.replace(/[^A-Za-z ]/g, '').trim(); // "🔴 Critical" -> "Critical"

test('one mission per ticket file, ids 00..15 in order', () => {
  const files = fs.readdirSync(path.join(ROOT, 'tickets')).filter(f => /^\d{2}-.*\.md$/.test(f)).sort();
  assert.deepEqual(MISSIONS.map(m => m.ticket), files.map(f => 'tickets/' + f));
  assert.deepEqual(MISSIONS.map(m => m.id), files.map(f => f.slice(0, 2)));
  assert.equal(new Set(MISSIONS.map(m => m.id)).size, MISSIONS.length);
});

test('every mission belongs to a known section, and every section is used', () => {
  const ids = SECTIONS.map(s => s.id);
  for (const m of MISSIONS) assert.ok(ids.includes(m.section), `${m.id}: unknown section ${m.section}`);
  for (const s of SECTIONS) assert.ok(MISSIONS.some(m => m.section === s.id), `section ${s.id} has no missions`);
});

for (const m of MISSIONS) {
  test(`ticket ${m.id}: title, sender and priority match the Markdown`, () => {
    const t = splitTicket(read(m.ticket));
    assert.equal(t.heading, `Ticket ${m.id}: ${m.title}`);
    assert.equal(t.from, m.from);
    assert.equal(t.priority === null ? null : plainPriority(t.priority), m.priority);
  });

  test(`ticket ${m.id}: check and incident point at real things`, () => {
    const text = read(m.ticket);
    if (m.check) {
      assert.match(checkSh, new RegExp(`^\\s*${m.check}[|)]`, 'm'), `check.sh has no case for ${m.check}`); // "07|7)" or "10)"
      assert.ok(text.includes(`./scripts/check.sh ${m.check}`), `ticket ${m.id} does not mention ./scripts/check.sh ${m.check}`);
    } else {
      assert.ok(!/\.\/scripts\/check\.sh \d/.test(text), `ticket ${m.id} mentions a check but missions.js has none`);
    }
    if (m.incident) {
      assert.ok(fs.existsSync(path.join(ROOT, m.incident.script)), `${m.incident.script} is missing`);
      assert.ok(text.includes('./' + m.incident.script), `ticket ${m.id} does not mention ./${m.incident.script}`);
      assert.equal(m.kind, 'incident');
    }
  });
}

test('byId', () => {
  assert.equal(byId('07').ticket, 'tickets/07-harden-deployment.md');
  assert.equal(byId('99'), null);
  assert.equal(byId('../README'), null);
});
