// A Markdown renderer for the documented subset the tickets use, and nothing more.
//
// Supported: # headings, paragraphs, **bold**, *italic*, `inline code`, ``` fenced code,
// - / 1. lists (nested by indentation, items may contain code blocks and sub-lists),
// > blockquotes, [text](url) links, bare http(s) URLs, and hint blocks written exactly as
// <details><summary>Title</summary> ... </details>.
//
// Everything else is shown as text: ALL text is HTML-escaped, and <details>/<summary> are
// the only tags ever produced from the source. Links are allowed only for http(s) and
// relative URLs. The output goes into the page with innerHTML, so test/markdown-lite.test.js
// renders every ticket and checks that no other tag gets through.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MarkdownLite = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c]);

  // ---------- inline ----------

  // href is already HTML-escaped. Only http(s), in-page (#) and relative paths are linked.
  function link(href, label) {
    const raw = href.replace(/&amp;/g, '&');
    const external = /^https?:\/\//i.test(raw);
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(raw) && !raw.startsWith('//');
    if (!external && !relative) return null; // javascript:, data:, mailto: ... are never linked
    return '<a href="' + href + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + label + '</a>';
  }

  function formatText(text) {
    let s = esc(text);
    // [label](url)
    // (a refused link stays as its escaped source text)
    s = s.replace(/\[([^\]]+)\]\(([^()\s]+)\)/g, (all, label, href) => link(href, label) || all);
    // bare URLs at the start, after whitespace or "(" (not inside an href="" we just wrote)
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<\u0000]*[^\s<\u0000.,;:!?)'"])/g, (all, pre, url) => pre + (link(url, url) || url));
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>');
    return s;
  }

  // Code spans are swapped for placeholders first, so nothing inside backticks is ever
  // formatted, while **bold `with code` inside** still works. The source cannot contain the
  // placeholder character: NUL is removed from the input before anything else.
  function inline(text) {
    const codes = [];
    const s = String(text).replace(/\u0000/g, '').replace(/`([^`]+)`/g, (all, code) => {
      codes.push('<code>' + esc(code) + '</code>');
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    return formatText(s).replace(/\u0000(\d+)\u0000/g, (all, n) => codes[Number(n)]);
  }

  // ---------- blocks ----------

  const FENCE = /^```([A-Za-z0-9_-]*)\s*$/;
  const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
  const DETAILS = /^<details><summary>(.*)<\/summary>\s*$/;
  const ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  const indentOf = line => line.match(/^ */)[0].length;
  const blank = line => !line.trim();
  const startsBlock = line => FENCE.test(line) || HEADING.test(line) || DETAILS.test(line) || /^>/.test(line) || ITEM.test(line);

  function parseBlocks(lines) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (blank(line)) { i++; continue; }
      let m;

      if ((m = line.match(FENCE))) { // fenced code: everything up to the closing fence, verbatim
        const body = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
        i++; // closing fence (or end of input)
        out.push('<pre><code' + (m[1] ? ' class="lang-' + esc(m[1]) + '"' : '') + '>' + esc(body.join('\n')) + '</code></pre>');
        continue;
      }

      if ((m = line.match(HEADING))) {
        const n = m[1].length;
        out.push('<h' + n + '>' + inline(m[2]) + '</h' + n + '>');
        i++;
        continue;
      }

      if ((m = line.match(DETAILS))) { // hint block; nested <details> are counted
        const body = [];
        let depth = 1;
        i++;
        while (i < lines.length) {
          if (DETAILS.test(lines[i])) depth++;
          else if (/^<\/details>\s*$/.test(lines[i]) && --depth === 0) break;
          body.push(lines[i++]);
        }
        i++;
        out.push('<details><summary>' + inline(m[1]) + '</summary>' + parseBlocks(body) + '</details>');
        continue;
      }

      if (/^>/.test(line)) {
        const body = [];
        while (i < lines.length && /^>/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ''));
        out.push('<blockquote>' + parseBlocks(body) + '</blockquote>');
        continue;
      }

      if ((m = line.match(ITEM)) && m[1].length === 0) {
        const r = parseList(lines, i);
        out.push(r.html);
        i = r.next;
        continue;
      }

      // paragraph: until a blank line or the start of another block
      const para = [line.trim()];
      i++;
      while (i < lines.length && !blank(lines[i]) && !startsBlock(lines[i])) para.push(lines[i++].trim());
      out.push('<p>' + inline(para.join(' ')) + '</p>');
    }
    return out.join('');
  }

  // A list starting at lines[start] (marker at column 0). Lines indented at least as far as
  // an item's text belong to that item and are parsed as blocks of their own (code, sub-lists).
  function parseList(lines, start) {
    const first = lines[start].match(ITEM);
    const ordered = /\d/.test(first[2]);
    const sameKind = mk => ordered === /\d/.test(mk);
    const items = [];
    let i = start;
    while (i < lines.length) {
      const m = lines[i].match(ITEM);
      if (!m || m[1].length !== 0 || !sameKind(m[2])) break;
      const contentIndent = lines[i].length - m[3].length; // the column where the item's text starts
      const body = [m[3]];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (blank(l)) {
          let j = i;
          while (j < lines.length && blank(lines[j])) j++;
          if (j < lines.length && indentOf(lines[j]) >= contentIndent) { // the item continues after the gap
            while (i < j) { body.push(''); i++; }
            continue;
          }
          break;
        }
        if (indentOf(l) >= contentIndent) { body.push(l.slice(contentIndent)); i++; continue; }
        if (ITEM.test(l) || startsBlock(l)) break;
        body.push(l.trim()); i++; // lazy continuation of the item's first paragraph
      }
      items.push(body);
      // a blank line between two items of the same list does not end the list
      let j = i;
      while (j < lines.length && blank(lines[j])) j++;
      const next = j < lines.length && lines[j].match(ITEM);
      if (next && next[1].length === 0 && sameKind(next[2])) i = j;
      else break;
    }
    const tag = ordered ? 'ol' : 'ul';
    const startNum = ordered ? parseInt(first[2], 10) : 1;
    const open = '<' + tag + (ordered && startNum !== 1 ? ' start="' + startNum + '"' : '') + '>';
    return { html: open + items.map(b => '<li>' + parseBlocks(b) + '</li>').join('') + '</' + tag + '>', next: i };
  }

  function render(markdown) {
    return parseBlocks(String(markdown).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'));
  }

  // Splits a ticket file into its header fields and the body to render.
  // "# Ticket 07: Title", "**From:** ...", "**Priority:** ..." are taken out of the body.
  function splitTicket(markdown) {
    const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
    const meta = { heading: null, from: null, priority: null };
    const body = [];
    for (const line of lines) {
      let m;
      if (meta.heading === null && (m = line.match(/^#\s+(.+?)\s*$/))) { meta.heading = m[1]; continue; }
      if (meta.from === null && (m = line.match(/^\*\*From:\*\*\s*(.+?)\s*$/))) { meta.from = m[1]; continue; }
      if (meta.priority === null && (m = line.match(/^\*\*Priority:\*\*\s*(.+?)\s*$/))) { meta.priority = m[1]; continue; }
      body.push(line);
    }
    while (body.length && blank(body[0])) body.shift();
    return Object.assign(meta, { body: body.join('\n') });
  }

  return { render, inline, splitTicket, esc };
});
