// Dashboard UI. An adapter only: it asks the server for data and renders it.
// Phase 2: checks can be run from the page. The server decides what actually runs.
(function () {
  'use strict';

  const MD = window.MarkdownLite;
  const esc = MD.esc;
  const STORE_KEY = 'lastSysadmin.devsecops.v1'; // the-last-sysadmin's naming, for an easy port later
  const PRIORITY_CLASS = { Critical: 'p1', High: 'p2', Normal: 'p3' };
  const KIND_LABEL = { ticket: 'Ticket', incident: 'Incident', capstone: 'Capstone' };
  const POLL_MS = 1000;
  const $ = id => document.getElementById(id);

  let data = null; // { sections, missions }
  let progress = { checkable: 0, passing: 0, tickets: {} };
  let job = null; // the running job, or the latest one
  let token = null;
  let current = null;
  let pollTimer = null;
  const tickets = new Map(); // id -> markdown

  // ---------- preferences (this browser only; storage may be unavailable) ----------
  function loadPrefs() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function savePrefs(p) { try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (_) { /* ignore */ } }
  const prefs = loadPrefs();

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error(url + ' answered HTTP ' + res.status);
    return res.json();
  }
  async function getToken(fresh) {
    if (!token || fresh) token = (await getJSON('/api/session')).token;
    return token;
  }
  async function post(url) {
    const go = async () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': await getToken(), Accept: 'application/json' }, body: '{}' });
    let res = await go();
    if (res.status === 403) { await getToken(true); res = await go(); } // the server restarted: new session token
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  const running = () => job && job.state === 'running';
  const status = id => progress.tickets[id] || null;
  const ago = iso => {
    if (!iso) return '';
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return new Date(iso).toLocaleDateString();
  };
  const elapsed = j => Math.max(0, Math.round(((j.endedAt ? Date.parse(j.endedAt) : Date.now()) - Date.parse(j.startedAt)) / 1000));

  // ---------- header ----------
  function renderHud() {
    const busy = running() ? `<span class="mode busy">Running ${esc(job.display)}…</span>` : '';
    $('hud').innerHTML = `${busy}<span class="score"><b>${progress.passing}</b> / ${progress.checkable} checks passing</span>`;
  }

  // ---------- ticket list ----------
  function mark(m) {
    if (running() && job.mission === m.id) return '<span class="st st-run" title="Check running">●</span>';
    const s = status(m.id);
    if (!s) return '';
    return s.ok ? '<span class="st st-pass" title="Check passed">✓</span>' : '<span class="st st-fail" title="Check failing">✗</span>';
  }
  function renderList() {
    $('list').innerHTML = data.sections.map(s => {
      const ms = data.missions.filter(m => m.section === s.id);
      if (!ms.length) return '';
      const done = ms.filter(m => status(m.id) && status(m.id).ok).length;
      const checkable = ms.filter(m => m.check).length;
      return `<div class="lvl"><div class="lvl-head"><span class="eyebrow">${esc(s.title)}</span><span class="count">${checkable ? `${done}/${checkable}` : ms.length}</span></div>
        <div class="lvl-topic">${esc(s.intro)}</div>
        ${ms.map(m => `<button class="mission${current && current.id === m.id ? ' on' : ''}" type="button" data-id="${esc(m.id)}"${current && current.id === m.id ? ' aria-current="true"' : ''}>
          <span class="num">${esc(m.id)}</span>
          <span class="m-main"><span class="m-kind">${esc(KIND_LABEL[m.kind] || m.kind)}${m.priority === 'Critical' ? ' · <span class="crit">Critical</span>' : ''}</span>${esc(m.title)}</span>
          ${mark(m)}
        </button>`).join('')}
      </div>`;
    }).join('');
  }

  // ---------- one ticket ----------
  const copyBtn = command => `<button class="btn" type="button" data-copy="${esc(command)}">Copy</button>`;

  function checkBox(m) {
    const mine = job && job.mission === m.id;
    const otherBusy = running() && !mine;
    let btn;
    if (running() && mine) btn = `<button class="btn primary" type="button" disabled>Running… ${elapsed(job)} s</button>`;
    else if (otherBusy) btn = `<button class="btn primary" type="button" disabled title="Only one check runs at a time">Wait: ${esc(job.display)} is running</button>`;
    else btn = `<button class="btn primary" type="button" data-run="${esc(m.id)}">Run check</button>`;
    return `<div class="box check"><span class="label">Check your work</span>
      <div class="cmd"><code>${esc(m.check.command)}</code>${copyBtn(m.check.command)}</div>
      <div class="run-row">${btn}<span class="hint">Runs the same check as the terminal command. Some take a few minutes.</span></div></div>`;
  }

  function resultsBox(m) {
    const mine = job && job.mission === m.id ? job : null;
    const s = status(m.id);
    if (!mine && !s) return '';
    let head, list = '', extra = '';
    const results = (mine && mine.result && mine.result.results) || (s && s.results) || [];
    if (mine && mine.state === 'running') {
      head = `<span class="res-state run">Running</span> <span class="muted">${elapsed(mine)} s</span>`;
    } else if (mine && mine.state !== 'done') {
      head = `<span class="res-state fail">${mine.state === 'timeout' ? 'Timed out' : 'Did not finish'}</span> <span class="muted">${esc(mine.error || '')}</span>`;
    } else {
      const r = (mine && mine.result) || s;
      const at = (mine && mine.endedAt) || (s && s.at);
      head = r.ok ? `<span class="res-state pass">All checks passed</span>` : `<span class="res-state fail">${r.failed} failing</span>`;
      head += ` <span class="muted">${esc(ago(at))}</span>`;
    }
    if (results.length && !(mine && mine.state === 'running')) {
      list = `<ul class="results">${results.map(r => `<li class="r-${r.status.toLowerCase()}"><span class="r-mark">${r.status === 'PASS' ? '✓' : r.status === 'FAIL' ? '✗' : '!'}</span>${esc(r.label)}</li>`).join('')}</ul>`;
    }
    if (mine && mine.log) {
      const lines = mine.log.split('\n');
      const tail = mine.state === 'running' ? lines.slice(-40).join('\n') : mine.log;
      extra = `<details class="log"${mine.state === 'running' || mine.state !== 'done' ? ' open' : ''}><summary>Output${mine.logTruncated ? ' (truncated)' : ''}</summary><pre>${esc(tail)}</pre></details>`;
    }
    return `<section class="box result" aria-live="polite"><span class="label">Last result</span><div class="res-head">${head}</div>${list}${extra}</section>`;
  }

  function renderBrief(m, markdown) {
    const section = data.sections.find(s => s.id === m.section);
    const t = MD.splitTicket(markdown);
    const boxes = [];
    if (m.incident) boxes.push(`<div class="box incident"><span class="label">${esc(m.incident.verb)}</span>
      <div class="cmd"><code>${esc(m.incident.command)}</code>${copyBtn(m.incident.command)}</div>
      <p class="hint">Run it in the terminal before you start.</p></div>`);
    if (m.check) boxes.push(checkBox(m));
    const openLog = $('brief').querySelector('details.log');
    const keepScroll = $('brief').querySelector('.view');
    const scroll = keepScroll && current && keepScroll.dataset.id === m.id ? keepScroll.scrollTop : 0;
    $('brief').innerHTML = `<div class="view" data-id="${esc(m.id)}"><div class="inner">
      <div class="eyebrow">${esc(section ? section.title : '')} · ${esc(KIND_LABEL[m.kind] || 'Ticket')} ${esc(m.id)}</div>
      <h1>${esc(m.title)}</h1>
      <div class="tk-line">
        ${m.from ? `<span>From <b>${esc(m.from)}</b></span>` : ''}
        ${m.priority ? `<span class="pill ${PRIORITY_CLASS[m.priority] || ''}">${esc(m.priority)}</span>` : ''}
        ${m.tools.map(x => `<span class="pill tool">${esc(x)}</span>`).join('')}
      </div>
      ${boxes.length ? `<div class="cmds">${boxes.join('')}</div>` : ''}
      ${m.check ? resultsBox(m) : ''}
      <article class="md">${MD.render(t.body)}</article>
    </div></div>`;
    // Re-rendering during a run must not jump the page or close what the reader opened.
    const view = $('brief').querySelector('.view');
    if (scroll) view.scrollTop = scroll;
    const log = $('brief').querySelector('details.log');
    if (log && openLog && openLog.open) log.open = true;
    if (log && log.open) { const pre = log.querySelector('pre'); pre.scrollTop = pre.scrollHeight; }
  }

  function refresh() {
    renderHud();
    if (!data) return;
    renderList();
    if (current && tickets.has(current.id)) renderBrief(current, tickets.get(current.id));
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

  // ---------- running a check ----------
  async function runCheck(id) {
    let r;
    try { r = await post(`/api/missions/${encodeURIComponent(id)}/check`); }
    catch (e) { return notice(`Could not reach the dashboard server: ${e.message}`); }
    if (r.status === 202 || r.status === 409) {
      job = r.body.job || job;
      if (r.status === 409) notice('Another check is already running. Try again when it has finished.');
      refresh();
      poll();
      return;
    }
    notice(r.body.error || `The server answered HTTP ${r.status}.`);
  }

  function notice(msg) {
    const n = $('notice');
    n.textContent = msg;
    n.hidden = false;
    clearTimeout(notice.t);
    notice.t = setTimeout(() => { n.hidden = true; }, 6000);
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (!job || job.state !== 'running') return;
    try {
      const j = (await getJSON(`/api/jobs/${encodeURIComponent(job.id)}`)).job;
      const finished = j.state !== 'running';
      job = j;
      if (finished) progress = await getJSON('/api/progress');
      refresh();
      if (finished) return;
    } catch (_) { /* server restarting: keep trying */ }
    pollTimer = setTimeout(poll, POLL_MS);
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
    all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  $('brief').addEventListener('click', async e => {
    const run = e.target.closest('button[data-run]');
    if (run) { run.disabled = true; return runCheck(run.dataset.run); }
    const b = e.target.closest('button[data-copy]');
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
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
      [data, progress, job] = await Promise.all([getJSON('/api/missions'), getJSON('/api/progress'), getJSON('/api/jobs/current').then(r => r.job)]);
    } catch (e) {
      $('list').innerHTML = `<div class="error">Could not load the tickets (${esc(e.message)}). Is the dashboard running? Try <code>./scripts/dashboard.sh status</code>.</div>`;
      $('brief').innerHTML = '';
      return;
    }
    renderHud();
    const fromHash = location.hash.match(/^#\/ticket\/(\d{2})$/);
    await show((fromHash && fromHash[1]) || prefs.last || data.missions[0].id);
    poll(); // a check started before this page loaded keeps updating here
  })();
})();
