// Dashboard UI. An adapter only: it asks the server for data and renders it.
// Phase 1 is read-only: commands are shown with a Copy button, to be run in the terminal.
(function () {
  'use strict';

  const MD = window.MarkdownLite;
  const esc = MD.esc;
  const STORE_KEY = 'lastSysadmin.devsecops.v1'; // the-last-sysadmin's naming, for an easy port later
  const PRIORITY_CLASS = { Critical: 'p1', High: 'p2', Normal: 'p3' };
  const KIND_LABEL = { ticket: 'Ticket', incident: 'Incident', capstone: 'Capstone' };
  const $ = id => document.getElementById(id);

  let data = null; // { sections, missions }
  let current = null;
  const tickets = new Map(); // id -> markdown

  // ---------- preferences (this browser only; storage may be unavailable) ----------
  function loadPrefs() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function savePrefs(p) { try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (_) { /* ignore */ } }
  const prefs = loadPrefs();

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(url + ' answered HTTP ' + res.status);
    return res.json();
  }

  // ---------- ticket list ----------
  function renderList() {
    $('list').innerHTML = data.sections.map(s => {
      const ms = data.missions.filter(m => m.section === s.id);
      if (!ms.length) return '';
      return `<div class="lvl"><div class="lvl-head"><span class="eyebrow">${esc(s.title)}</span><span class="count">${ms.length}</span></div>
        <div class="lvl-topic">${esc(s.intro)}</div>
        ${ms.map(m => `<button class="mission${current && current.id === m.id ? ' on' : ''}" type="button" data-id="${esc(m.id)}"${current && current.id === m.id ? ' aria-current="true"' : ''}>
          <span class="num">${esc(m.id)}</span>
          <span><span class="m-kind">${esc(KIND_LABEL[m.kind] || m.kind)}${m.priority === 'Critical' ? ' · <span class="crit">Critical</span>' : ''}</span>${esc(m.title)}</span>
        </button>`).join('')}
      </div>`;
    }).join('');
  }

  // ---------- one ticket ----------
  const cmdBox = (cls, label, command, hint) => `<div class="box ${cls}"><span class="label">${esc(label)}</span>
    <div class="cmd"><code>${esc(command)}</code><button class="btn" type="button" data-copy="${esc(command)}">Copy</button></div>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>`;

  function renderBrief(m, markdown) {
    const section = data.sections.find(s => s.id === m.section);
    const t = MD.splitTicket(markdown);
    const boxes = [];
    if (m.incident) boxes.push(cmdBox('incident', m.incident.verb, m.incident.command, 'Run it in the terminal before you start.'));
    if (m.check) boxes.push(cmdBox('check', 'Check your work', m.check.command, 'Prints PASS or FAIL for each objective.'));
    $('brief').innerHTML = `<div class="view"><div class="inner">
      <div class="eyebrow">${esc(section ? section.title : '')} · ${esc(KIND_LABEL[m.kind] || 'Ticket')} ${esc(m.id)}</div>
      <h1>${esc(m.title)}</h1>
      <div class="tk-line">
        ${m.from ? `<span>From <b>${esc(m.from)}</b></span>` : ''}
        ${m.priority ? `<span class="pill ${PRIORITY_CLASS[m.priority] || ''}">${esc(m.priority)}</span>` : ''}
        ${m.tools.map(x => `<span class="pill tool">${esc(x)}</span>`).join('')}
      </div>
      ${boxes.length ? `<div class="cmds">${boxes.join('')}</div>` : ''}
      <article class="md">${MD.render(t.body)}</article>
    </div></div>`;
  }

  async function show(id, { focus = false } = {}) {
    const m = data.missions.find(x => x.id === id) || data.missions[0];
    current = m;
    renderList();
    prefs.last = m.id;
    savePrefs(prefs);
    if (location.hash !== '#/ticket/' + m.id) history.replaceState(null, '', '#/ticket/' + m.id);
    document.title = `${m.id} · ${m.title} · DevSecOps Lab`;
    try {
      if (!tickets.has(m.id)) tickets.set(m.id, (await getJSON(`/api/missions/${encodeURIComponent(m.id)}/ticket`)).markdown);
      if (current !== m) return; // another ticket was picked while this one loaded
      renderBrief(m, tickets.get(m.id));
    } catch (e) {
      $('brief').innerHTML = `<div class="view"><div class="error">Could not load ticket ${esc(m.id)}: ${esc(e.message)}</div></div>`;
    }
    if (focus) $('brief').focus();
  }

  // ---------- events ----------
  $('list').addEventListener('click', e => {
    const b = e.target.closest('.mission');
    if (b) show(b.dataset.id, { focus: true });
  });
  // Up/Down move between tickets in the list.
  $('list').addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...$('list').querySelectorAll('.mission')];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    next.focus();
  });
  $('brief').addEventListener('click', async e => {
    const b = e.target.closest('button[data-copy]');
    if (!b) return;
    const text = b.dataset.copy;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
    catch (_) { // no clipboard access: select the command so Ctrl+C works
      const code = b.parentElement.querySelector('code');
      const r = document.createRange(); r.selectNodeContents(code);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      b.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  });
  window.addEventListener('hashchange', () => {
    const m = location.hash.match(/^#\/ticket\/(\d{2})$/);
    if (m && (!current || current.id !== m[1])) show(m[1]);
  });

  // ---------- start ----------
  (async function init() {
    try {
      data = await getJSON('/api/missions');
    } catch (e) {
      $('list').innerHTML = `<div class="error">Could not load the tickets (${esc(e.message)}). Is the dashboard running? Try <code>./scripts/dashboard.sh status</code>.</div>`;
      $('brief').innerHTML = '';
      return;
    }
    const fromHash = location.hash.match(/^#\/ticket\/(\d{2})$/);
    show((fromHash && fromHash[1]) || prefs.last || data.missions[0].id);
  })();
})();
