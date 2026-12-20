'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { render, splitTicket } = require('../markdown-lite.js');
const { MISSIONS } = require('../missions.js');

const ROOT = path.resolve(__dirname, '..', '..');
// The only tags the renderer may ever produce.
const ALLOWED = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'code', 'pre', 'ul', 'ol', 'li', 'blockquote', 'details', 'summary', 'a']);
const tagsIn = html => [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map(m => m[1].toLowerCase());

test('escapes HTML everywhere', () => {
  const html = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n`<base href=//evil>`\n\n```\n<iframe>\n```');
  for (const t of tagsIn(html)) assert.ok(ALLOWED.has(t), `unexpected tag <${t}> in ${html}`);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&lt;base href=//evil&gt;'));
});

test('quotes cannot break out of attributes', () => {
  const html = render('[x](https://a.example/"onmouseover="alert(1))');
  assert.ok(!html.includes('" onmouseover'), html);
  assert.ok(!/onmouseover="/.test(html), html);
});

test('only http(s) and relative links become links', () => {
  assert.ok(!render('[x](javascript:alert(1))').includes('<a'));
  assert.ok(!render('[x](data:text/html,hi)').includes('<a'));
  assert.ok(!render('[x](//evil.example/)').includes('<a'));
  assert.match(render('[docs](https://kyverno.io/docs/)'), /<a href="https:\/\/kyverno\.io\/docs\/" target="_blank" rel="noopener noreferrer">docs<\/a>/);
  assert.match(render('[readme](../README.md)'), /<a href="\.\.\/README\.md">readme<\/a>/);
});

test('bare URLs are linked without the trailing punctuation', () => {
  assert.match(render('Read https://www.wiz.io/blog/x/.'), /href="https:\/\/www\.wiz\.io\/blog\/x\/"/);
});

test('inline formatting, and nothing formatted inside code', () => {
  assert.equal(render('a **b** *c* `*d*`'), '<p>a <strong>b</strong> <em>c</em> <code>*d*</code></p>');
  assert.equal(render('**Do not push `x`.**'), '<p><strong>Do not push <code>x</code>.</strong></p>');
});

test('nested lists keep their code blocks and sub-lists', () => {
  const md = '1. Run:\n   ```bash\n   echo hi\n   ```\n2. Write a report with:\n   - **Summary**\n   - Evidence\n\nAfter.';
  assert.equal(render(md), '<ol><li><p>Run:</p><pre><code class="lang-bash">echo hi</code></pre></li><li><p>Write a report with:</p><ul><li><p><strong>Summary</strong></p></li><li><p>Evidence</p></li></ul></li></ol><p>After.</p>');
});

test('hint blocks', () => {
  assert.equal(render('<details><summary>Hint: <b>x</b></summary>\n\nUse `y`.\n</details>'), '<details><summary>Hint: &lt;b&gt;x&lt;/b&gt;</summary><p>Use <code>y</code>.</p></details>');
});

test('splitTicket takes the header fields out of the body', () => {
  const t = splitTicket('# Ticket 99: Test\n\n**From:** Priya\n**Priority:** 🔴 Critical\n\n> Do it.\n');
  assert.deepEqual([t.heading, t.from, t.priority, t.body], ['Ticket 99: Test', 'Priya', '🔴 Critical', '> Do it.\n']);
});

for (const m of MISSIONS) {
  test(`ticket ${m.id} renders with only allowed tags and every hint and code block`, () => {
    const src = fs.readFileSync(path.join(ROOT, m.ticket), 'utf8');
    const html = render(splitTicket(src).body);
    for (const t of tagsIn(html)) assert.ok(ALLOWED.has(t), `ticket ${m.id}: unexpected <${t}>`);
    assert.equal((html.match(/<details>/g) || []).length, (src.match(/^<details>/gm) || []).length, 'hint blocks');
    const fences = (src.match(/^\s*```/gm) || []).length / 2;
    assert.equal((html.match(/<pre>/g) || []).length, fences, 'code blocks');
    assert.ok(!html.includes('**'), `ticket ${m.id}: unrendered bold`);
  });
}
