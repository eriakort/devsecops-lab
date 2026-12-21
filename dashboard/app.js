// Dashboard UI. An adapter only: it asks the server for data and renders it.
// The server decides what can run; this page only asks.
(function () {
  'use strict';

  const MD = window.MarkdownLite;
  const esc = MD.esc;
  const STORE_KEY = 'lastSysadmin.devsecops.v1'; // the-last-sysadmin's naming, for an easy port later
  const PRIORITY_CLASS = { Critical: 'p1', High: 'p2', Normal: 'p3' };
  const KIND_LABEL = { ticket: 'Ticket', incident: 'Incident', capstone: 'Capstone' };
  const CLUSTER = {
    running: ['ok', 'Cluster running'],
    absent: ['off', 'No cluster yet'],
    'tools-missing': ['bad', 'kind is not installed'],
    unknown: ['off', 'Cluster status unknown'],
  };
  const POLL_MS = 1000;
  const $ = id => document.getElementById(id);
  // The read-only copy on GitHub Pages (built by build-static.js) says so in a <meta> tag:
  // it reads data/*.json instead of the API, and has no buttons that run anything.
  const metaContent = name => { const el = document.querySelector(`meta[name="${name}"]`); return el ? el.getAttribute('content') || '' : ''; };
  const STATIC = metaContent('lab-mode') === 'static';
  const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(metaContent('lab-repo')) ? metaContent('lab-repo') : '';

  let data = null; // { sections, missions }
  let progress = { checkable: 0, passing: 0, tickets: {} };
  let lab = null; // { cluster, pods, checkedAt }
  let job = null; // the running job, or the latest one (without its full output)
  let out = { id: null, text: '' }; // output of `job`, built up piece by piece while it runs
  let token = null;
  let page = null; // 'lab' or a mission
  let pollTimer = null;
  const tickets = new Map(); // id -> markdown

  // ---------- preferences (this browser only; storage may be unavailable) ----------
  function loadPrefs() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function savePrefs(p) { try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (_) { /* ignore */ } }
  const prefs = loadPrefs();

  // ---------- server ----------
  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error(url + ' answered HTTP ' + res.status);
    return res.json();
  }
  async function getToken(fresh) {
    if (!token || fresh) token = (await getJSON('/api/session')).token;
    return token;
  }
  async function post(url, body = {}) {
    const go = async () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': await getToken(), Accept: 'application/json' }, body: JSON.stringify(body) });
    let res = await go();
    if (res.status === 403) { await getToken(true); res = await go(); } // the server restarted: new session token
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }
  async function loadLab(fresh) {
    if (STATIC) return;
    try { lab = await getJSON('/api/lab/status' + (fresh ? '?fresh=1' : '')); } catch (_) { lab = null; }
  }
  const ticketURL = id => (STATIC ? `data/tickets/${encodeURIComponent(id)}.json` : `/api/missions/${encodeURIComponent(id)}/ticket`);

  // ---------- small helpers ----------
  const running = () => !!job && job.state === 'running';
  const status = id => progress.tickets[id] || null;
  const isLab = j => j && (j.action === 'lab-up' || j.action === 'lab-reset');
  const jobPage = j => (isLab(j) ? '#/lab' : j && j.action === 'cmd' ? '#/terminal' : '#/ticket/' + j.mission);
  const elapsed = j => Math.max(0, Math.round(((j.endedAt ? Date.parse(j.endedAt) : Date.now()) - Date.parse(j.startedAt)) / 1000));
  const ago = iso => {
    if (!iso) return '';
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return new Date(iso).toLocaleDateString();
  };
  const copyBtn = command => `<button class="btn" type="button" data-copy="${esc(command)}">Copy</button>`;
  const secs = j => `<span data-elapsed="${esc(j.id)}">${elapsed(j)}</span> s`;

  // A start button, or why it cannot start right now.
  function actionBtn(attrs, label, { mine = false } = {}) {
    if (running() && mine) return `<button class="btn primary" type="button" disabled>Running… ${secs(job)}</button>`;
    if (running()) return `<button class="btn primary" type="button" disabled title="One job at a time">Wait: ${esc(job.display)} is running</button>`;
    return `<button class="btn primary" type="button" ${attrs}>${esc(label)}</button>`;
  }

  // State + live output of a job. The <pre> gets new output appended while the job runs.
  function jobBox(j, title) {
    let head;
    if (j.state === 'running') head = `<span class="res-state run">Running</span> <span class="muted">${secs(j)}</span>`;
    else if (j.state === 'done') head = `<span class="res-state pass">Done</span> <span class="muted">${secs(j)}</span>`;
    else head = `<span class="res-state fail">${j.state === 'timeout' ? 'Timed out' : 'Failed'}</span> <span class="muted">${secs(j)}</span>`;
    const log = out.id === j.id ? out.text : (j.log || '');
    return `<section class="box result"><span class="label">${esc(title)}</span><div class="res-head">${head}</div>
      <pre data-log="${esc(j.id)}" tabindex="0" role="region" aria-label="Output of ${esc(j.display)}">${esc(log) || '<span class="muted">(no output yet)</span>'}</pre></section>`;
  }

  // ---------- HUD ----------
  function renderHud() {
    if (STATIC) {
      $('hud').innerHTML = `<span class="mode" title="Checks, incidents and lab controls run in your codespace">Read-only copy</span>`
        + `<a class="btn" href="https://github.com/codespaces" target="_blank" rel="noopener noreferrer" title="Open your existing Codespaces">Open my Codespaces</a>`
        + (REPO ? `<a class="btn primary" href="https://github.com/${esc(REPO)}/generate" target="_blank" rel="noopener noreferrer" title="Use this template: creates your own copy of the lab on GitHub, then open a codespace on it">Start the lab: make your copy</a>` : '');
      return;
    }
    const busy = running() ? `<a class="mode busy" href="${jobPage(job)}">Running ${esc(job.display)}…</a>` : '';
    $('hud').innerHTML = `${busy}<span class="score"><b>${progress.passing}</b> / ${progress.checkable} checks passing</span>`;
  }

  // ---------- list ----------
  function mark(m) {
    if (running() && job.mission === m.id) return '<span class="st st-run" title="Running">●</span>';
    const s = status(m.id);
    if (!s) return '';
    return s.ok ? '<span class="st st-pass" title="Check passed">✓</span>' : '<span class="st st-fail" title="Check failing">✗</span>';
  }
  function renderList() {
    const [cls, label] = CLUSTER[(lab && lab.cluster) || 'unknown'];
    const labOn = page === 'lab';
    const labMark = running() && isLab(job) ? '<span class="st st-run" title="Running">●</span>' : `<span class="dot ${cls}" title="${esc(label)}"></span>`;
    let html = STATIC ? '' : `<div class="lvl"><button class="mission lab${labOn ? ' on' : ''}" type="button" data-id="lab"${labOn ? ' aria-current="true"' : ''}>
        <span class="num">⌂</span><span class="m-main"><span class="m-kind">Lab controls</span>${esc(label)}</span>${labMark}</button></div>`;
    html += STATIC ? '' : `<div class="lvl"><button class="mission lab${page === 'terminal' ? ' on' : ''}" type="button" data-id="terminal"${page === 'terminal' ? ' aria-current="true"' : ''}>
        <span class="num">▸</span><span class="m-main"><span class="m-kind">Terminal</span>Run allow-listed commands</span></button></div>`;
    html += data.sections.map(s => {
      const ms = data.missions.filter(m => m.section === s.id);
      if (!ms.length) return '';
      const done = ms.filter(m => status(m.id) && status(m.id).ok).length;
      const checkable = ms.filter(m => m.check).length;
      return `<div class="lvl"><div class="lvl-head"><span class="eyebrow">${esc(s.title)}</span><span class="count">${checkable && !STATIC ? `${done}/${checkable}` : ms.length}</span></div>
        <div class="lvl-topic">${esc(s.intro)}</div>
        ${ms.map(m => { const on = page && page.id === m.id; return `<button class="mission${on ? ' on' : ''}" type="button" data-id="${esc(m.id)}"${on ? ' aria-current="true"' : ''}>
          <span class="num">${esc(m.id)}</span>
          <span class="m-main"><span class="m-kind">${esc(KIND_LABEL[m.kind] || m.kind)}${m.priority === 'Critical' ? ' · <span class="crit">Critical</span>' : ''}</span>${esc(m.title)}</span>
          ${mark(m)}
        </button>`; }).join('')}
      </div>`;
    }).join('');
    $('list').innerHTML = html;
  }

  // ---------- a ticket ----------
  function checkResults(m) {
    const s = status(m.id);
    const mine = job && job.mission === m.id && job.action === 'check' ? job : null;
    if (mine && mine.state === 'running') return jobBox(mine, 'Check');
    if (mine && mine.state !== 'done') return jobBox(mine, 'Check');
    const r = (mine && mine.result) || s;
    if (!r) return '';
    const at = (mine && mine.endedAt) || (s && s.at);
    const head = (r.ok ? '<span class="res-state pass">All checks passed</span>' : `<span class="res-state fail">${r.failed} failing</span>`) + ` <span class="muted">${esc(ago(at))}</span>`;
    const list = (r.results || []).length ? `<ul class="results">${r.results.map(x => `<li class="r-${x.status.toLowerCase()}"><span class="r-mark">${x.status === 'PASS' ? '✓' : x.status === 'FAIL' ? '✗' : '!'}</span>${esc(x.label)}</li>`).join('')}</ul>` : '';
    const log = mine && out.id === mine.id && out.text ? `<details class="log"><summary>Output</summary><pre data-log="${esc(mine.id)}" tabindex="0" role="region" aria-label="Output of ${esc(mine.display)}">${esc(out.text)}</pre></details>` : '';
    return `<section class="box result"><span class="label">Last check</span><div class="res-head">${head}</div>${list}${log}</section>`;
  }

  // ---------- visual key points ----------
  function keyPoints(m) {
    const v = m.visuals;
    if (!v) return '';
    const points = (v.points || []).map(p => `<li>${esc(p)}</li>`).join('');
    const diagrams = (v.diagrams || []).map(src => `<figure class="visual"><img src="${esc(src)}" alt="Diagram for ticket ${esc(m.id)}"></figure>`).join('');
    const anim = v.animation ? `<figure class="visual"><video src="${esc(v.animation)}" controls preload="metadata" aria-label="Animation for ticket ${esc(m.id)}"></video></figure>` : '';
    return `<details class="keypoints">
      <summary>Key points & visuals</summary>
      <ul class="kp-list">${points}</ul>
      ${diagrams}${anim}
    </details>`;
  }

  // markdown may still be loading (undefined): the header renders straight away.
  function renderTicket(m, markdown) {
    const section = data.sections.find(s => s.id === m.section);
    const t = markdown == null ? null : MD.splitTicket(markdown);
    const boxes = [];
    if (m.incident) boxes.push(`<div class="box incident"><span class="label">${esc(m.incident.verb)}</span>
      <div class="cmd"><code>${esc(m.incident.command)}</code>${copyBtn(m.incident.command)}</div>
      ${STATIC ? '' : actionBtn(`data-start="incident" data-id="${esc(m.id)}"`, m.incident.verb, { mine: job && job.mission === m.id && job.action === 'incident' })}</div>`);
    if (m.check) boxes.push(`<div class="box"><span class="label">Check your work</span>
      <div class="cmd"><code>${esc(m.check.command)}</code>${copyBtn(m.check.command)}</div>
      ${STATIC ? '' : actionBtn(`data-start="check" data-id="${esc(m.id)}"`, 'Run check', { mine: job && job.mission === m.id && job.action === 'check' })}</div>`);
    const tools = m.tools.length ? `<div class="tools">${m.tools.map(t => `<span class="pill tool">${esc(t)}</span>`).join('')}</div>` : '';
    return `<header class="tk-line"><span class="pill">${esc(m.id)}</span>${section ? `<span class="muted">${esc(section.title)}</span>` : ''}${m.priority ? `<span class="pill ${PRIORITY_CLASS[m.priority] || ''}">${esc(m.priority)}</span>` : ''}${tools}</header>
      <h1>${esc(m.title)}</h1>
      ${m.from ? `<p class="from">From: ${esc(m.from)}</p>` : ''}
      ${keyPoints(m)}
      ${t ? `<article class="md">${MD.render(t.body)}</article>` : '<p class="muted">Loading…</p>'}
      ${boxes.join('')}
      ${m.check && !STATIC ? checkResults(m) : ''}`;
  }

  // ---------- lab controls ----------
  function renderLab() {
    const labJob = job && isLab(job) ? job : null;
    return `<header class="tk-line"><span class="pill">Lab</span></header>
      <h1>Lab controls</h1>
      <p class="muted">Start or rebuild the cluster, or delete it. One job at a time across the whole lab.</p>
      <div class="box"><span class="label">Cluster</span>
        <div class="run-row">${actionBtn('data-start="lab-up"', lab && lab.cluster === 'running' ? 'Rebuild & redeploy' : 'Start the lab', { mine: labJob && labJob.action === 'lab-up' })}
        <button class="btn" type="button" data-refresh>Refresh status</button></div>
        <p class="muted small">${lab ? `Status: ${esc(lab.cluster)}${lab.pods ? ` · ${lab.pods.total} pods (${lab.pods.notReady} not ready)` : ''}` : 'Status unknown'}</p></div>
      <div class="box danger-box"><span class="label">Danger</span>
        <p class="muted small">Deletes the kind cluster. Your files are kept. Type <code>reset</code> to enable the button.</p>
        <div class="run-row"><label class="sr" for="resetConfirm">Type reset to confirm</label>
          <input id="resetConfirm" class="confirm" type="text" autocomplete="off" spellcheck="false" placeholder="reset">
          ${running() ? actionBtn('', '', { mine: labJob && labJob.action === 'lab-reset' }) : '<button class="btn danger" type="button" data-start="lab-reset" disabled>Delete the cluster</button>'}</div></div>
      ${labJob ? jobBox(labJob, labJob.action === 'lab-up' ? 'Start the lab' : 'Reset the lab') : ''}
      <p class="muted small">Tip: <code>kubectl get pods -A</code> in the terminal shows the same pods.</p>`;
  }

  // ---------- terminal (allow-listed commands, no shell) ----------
  function renderTerminal() {
    const quick = [
      'kubectl get pods -A',
      'kubectl get deploy,svc,networkpolicy -n shopfast',
      'trivy config --severity HIGH,CRITICAL iac/',
      'helm list -A',
    ];
    const termJob = job && job.action === 'cmd' ? job : null;
    return `<header class="tk-line"><span class="pill">Terminal</span></header>
      <h1>Lab terminal</h1>
      <p class="muted">Run common lab commands from the browser. Only an allow-list is accepted (no shell, no <code>delete</code>/<code>apply</code>/<code>exec</code> on kubectl, no destructive docker/git). Output streams like the other jobs.</p>
      <form class="term-form" id="termForm">
        <input id="termInput" class="confirm" type="text" autocomplete="off" spellcheck="false" placeholder="kubectl get pods -A" ${running() ? 'disabled' : ''}>
        <button class="btn primary" type="submit" ${running() ? 'disabled' : ''}>Run</button>
      </form>
      <div class="quick">${quick.map(c => `<button class="btn" type="button" data-term="${esc(c)}" ${running() ? 'disabled' : ''}>${esc(c)}</button>`).join('')}</div>
      ${termJob ? jobBox(termJob, termJob.display) : '<p class="muted small">No command running. Try one of the buttons above or type your own.</p>'}
      <p class="muted small">Allowed: kubectl, trivy, cosign, helm, kind, gitleaks, semgrep, docker (read-only), ls, cat, pwd, which, echo, curl, git (read-only).</p>`;
  }

  // ---------- page rendering ----------
  function renderPage() {
    const brief = $('brief');
    // Keep what the reader was doing: scroll position, typed confirmation, focus.
    const oldView = brief.querySelector('.view');
    const sameView = oldView && oldView.dataset.page === pageKey();
    const scroll = sameView ? oldView.scrollTop : 0;
    const typed = sameView && $('resetConfirm') ? $('resetConfirm').value : '';
    const hadFocus = sameView && document.activeElement && document.activeElement.id === 'resetConfirm';

    let inner;
    if (page === 'lab') inner = renderLab();
    else if (page === 'terminal') inner = renderTerminal();
    else inner = renderTicket(page, tickets.get(page.id));
    brief.innerHTML = `<div class="view" data-page="${esc(pageKey())}"><div class="inner">${inner}</div></div>`;

    const view = brief.querySelector('.view');
    if (scroll) view.scrollTop = scroll;
    if ($('resetConfirm')) {
      $('resetConfirm').value = typed;
      syncReset();
      if (hadFocus) $('resetConfirm').focus();
    }
    brief.querySelectorAll('pre[data-log]').forEach(pre => { pre.scrollTop = pre.scrollHeight; });
    // Code blocks can scroll sideways: keyboard users must be able to reach and scroll them.
    brief.querySelectorAll('article.md pre').forEach(pre => { pre.tabIndex = 0; });
  }
  const pageKey = () => (page === 'lab' ? 'lab' : page === 'terminal' ? 'terminal' : page ? page.id : '');

  function refresh() {
    renderHud();
    if (!data) return;
    renderList();
    if (page) renderPage();
  }

  // While a job runs: append new output and tick the timers, without re-rendering the page.
  function liveUpdate(added) {
    document.querySelectorAll(`[data-elapsed="${CSS.escape(job.id)}"]`).forEach(el => { el.textContent = String(elapsed(job)); });
    if (!added) return;
    document.querySelectorAll(`pre[data-log="${CSS.escape(job.id)}"]`).forEach(pre => {
      const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
      if (pre.firstElementChild) pre.textContent = ''; // "(no output yet)"
      pre.appendChild(document.createTextNode(added));
      if (atBottom) pre.scrollTop = pre.scrollHeight;
    });
  }

  async function show(target, { focus = false } = {}) {
    if ((target === 'lab' || target === 'terminal') && STATIC) target = data.missions[0].id; // no lab/terminal in the read-only copy
    if (target === 'lab') {
      page = 'lab';
      if (location.hash !== '#/lab') history.replaceState(null, '', '#/lab');
      document.title = 'Lab controls · DevSecOps Lab';
      refresh();
      if (focus) $('brief').focus();
      loadLab().then(refresh);
    } else if (target === 'terminal') {
      page = 'terminal';
      if (location.hash !== '#/terminal') history.replaceState(null, '', '#/terminal');
      document.title = 'Terminal · DevSecOps Lab';
      refresh();
      if (focus) $('brief').focus();
    } else {
      const m = data.missions.find(x => x.id === target) || data.missions[0];
      page = m;
      if (location.hash !== '#/ticket/' + m.id) history.replaceState(null, '', '#/ticket/' + m.id);
      document.title = `${m.id} · ${m.title} · DevSecOps Lab`;
      refresh();
      if (focus) $('brief').focus(); // at once: keyboard users should not wait for the text to load
      try {
        if (!tickets.has(m.id)) tickets.set(m.id, (await getJSON(ticketURL(m.id))).markdown);
        if (page === m) renderPage();
      } catch (e) {
        $('brief').innerHTML = `<div class="view"><div class="error">Could not load ticket ${esc(m.id)}: ${esc(e.message)}</div></div>`;
      }
    }
    prefs.last = target === 'lab' ? 'lab' : target === 'terminal' ? 'terminal' : page.id;
    savePrefs(prefs);
  }

  // ---------- starting and following jobs ----------
  const START = {
    check: id => `/api/missions/${encodeURIComponent(id)}/check`,
    incident: id => `/api/missions/${encodeURIComponent(id)}/incident`,
    'lab-up': () => '/api/lab/up',
    'lab-reset': () => '/api/lab/reset',
    cmd: () => '/api/lab/cmd',
  };

  async function start(action, id) {
    const body = action === 'lab-reset' ? { confirm: ($('resetConfirm') && $('resetConfirm').value.trim()) || '' }
      : action === 'cmd' ? { command: id || '' }
      : {};
    let r;
    try { r = await post(START[action](id), body); }
    catch (e) { notice(`Could not reach the dashboard server: ${e.message}`); return refresh(); }
    if (r.status === 202) {
      job = r.body.job;
      out = { id: job.id, text: '' };
      if (action === 'lab-reset' && $('resetConfirm')) $('resetConfirm').value = '';
      if (action === 'cmd' && $('termInput')) $('termInput').value = '';
    } else if (r.status === 409) {
      if (r.body.job) job = r.body.job;
      notice('Another job is already running. Try again when it has finished.');
    } else {
      notice(r.body.error || `The server answered HTTP ${r.status}.`);
    }
    refresh();
    poll();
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
    if (!running()) return;
    try {
      if (out.id !== job.id) out = { id: job.id, text: '' };
      const j = (await getJSON(`/api/jobs/${encodeURIComponent(job.id)}?since=${out.text.length}`)).job;
      const added = j.logOffset === out.text.length ? j.log : null;
      if (added === null) out.text = ''; // out of step (should not happen): fetch everything next time
      else out.text += added;
      const finished = j.state !== 'running';
      job = j;
      if (finished) {
        [progress] = await Promise.all([getJSON('/api/progress'), loadLab(true)]); // the job may have changed the lab
        refresh();
        return;
      }
      liveUpdate(added);
    } catch (_) { /* server restarting: keep trying */ }
    pollTimer = setTimeout(poll, POLL_MS);
  }

  // ---------- events ----------
  function syncReset() {
    const btn = document.querySelector('button[data-start="lab-reset"]');
    if (btn) btn.disabled = $('resetConfirm').value.trim() !== 'reset';
  }
  $('list').addEventListener('click', e => {
    const b = e.target.closest('.mission');
    if (b) show(b.dataset.id, { focus: true });
  });
  // Up/Down move between entries in the list.
  $('list').addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...$('list').querySelectorAll('.mission')];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  $('brief').addEventListener('input', e => { if (e.target.id === 'resetConfirm') syncReset(); });
  $('brief').addEventListener('keydown', e => {
    if (e.target.id === 'resetConfirm' && e.key === 'Enter' && e.target.value.trim() === 'reset' && !running()) start('lab-reset');
  });
  $('brief').addEventListener('click', async e => {
    const s = e.target.closest('button[data-start]');
    if (s) { s.disabled = true; return start(s.dataset.start, s.dataset.id); }
    const t = e.target.closest('button[data-term]');
    if (t && !running()) { return start('cmd', t.dataset.term); }
    if (e.target.closest('button[data-refresh]')) { await loadLab(true); return refresh(); }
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
  $('brief').addEventListener('submit', e => {
    if (e.target.id !== 'termForm') return;
    e.preventDefault();
    const input = $('termInput');
    if (input && input.value.trim() && !running()) start('cmd', input.value.trim());
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#/lab') { if (page !== 'lab') show('lab'); return; }
    if (location.hash === '#/terminal') { if (page !== 'terminal') show('terminal'); return; }
    const m = location.hash.match(/^#\/ticket\/(\d{2})$/);
    if (m && (!page || page === 'lab' || page === 'terminal' || page.id !== m[1])) show(m[1]);
  });

  // ---------- start ----------
  (async function init() {
    try {
      if (STATIC) {
        data = await getJSON('data/missions.json');
        progress = { checkable: data.missions.filter(m => m.check).length, passing: 0, tickets: {} };
        job = null;
      } else {
        [data, progress, job] = await Promise.all([getJSON('/api/missions'), getJSON('/api/progress'), getJSON('/api/jobs/current').then(r => r.job)]);
      }
    } catch (e) {
      $('list').innerHTML = STATIC
        ? `<div class="error">Could not load the tickets (${esc(e.message)}).</div>`
        : `<div class="error">Could not load the tickets (${esc(e.message)}). Is the dashboard running? Try <code>./scripts/dashboard.sh status</code>.</div>`;
      $('brief').innerHTML = '';
      return;
    }
    if (job) out = { id: job.id, text: job.log || '' };
    await loadLab();
    renderHud();
    const h = location.hash;
    const fromHash = h === '#/lab' ? 'lab' : h === '#/terminal' ? 'terminal' : (h.match(/^#\/ticket\/(\d{2})$/) || [])[1];
    await show(fromHash || prefs.last || data.missions[0].id);
    poll(); // a job started before this page loaded keeps updating here
  })();
})();
