# Lab dashboard

A web view of the lab's tickets that runs **inside the codespace**. It follows the conventions of [the-last-sysadmin](https://github.com/eriakort/the-last-sysadmin) (plain JavaScript, no framework or bundler, data separate from code, an allow-list of served files), with one difference: the-last-sysadmin simulates everything in the browser, while this lab runs real tools, so the dashboard needs a small local server.

## Files

| File | What it is |
|---|---|
| `missions.js` | **Data only.** One entry per ticket: section, title, sender, priority, its `check.sh` argument and incident script. The ticket text itself stays in `tickets/*.md`. |
| `markdown-lite.js` | Renders the Markdown subset the tickets use. Escapes all text; `<details>`/`<summary>` are the only tags it takes from the source; links only for http(s) and relative URLs. |
| `server.js` | Node's built-in `http` only (no npm packages). GET/HEAD only, listens on 127.0.0.1, serves only `public-files.js`, strict Content-Security-Policy. |
| `public-files.js` | The only files the server will send. |
| `index.html`, `style.css`, `app.js`, `favicon.svg` | The page. `app.js` only fetches data and renders it. Theme from the-last-sysadmin's AI Security trainer, with its own accent colour. |
| `test/*.test.js` | `node --test 'dashboard/test/*.test.js'` (also run by `.github/workflows/dashboard.yml`). |

`test/missions.test.js` checks `missions.js` against the tickets (titles, senders, priorities) and against `scripts/check.sh` and `incidents/`, so changing a ticket without updating `missions.js` fails the tests.

## Running it

The codespace starts it on every start (`postStartCommand`). By hand:

```bash
./scripts/dashboard.sh start|stop|restart|status|run
```

## Roadmap

1. **Read-only (this phase).** Tickets, sections, commands with a Copy button. Nothing runs.
2. **Checks.** A `--json` mode for `scripts/check.sh`; a separate `runner.js` that is the only code allowed to run anything: fixed actions from `missions.js`, `execFile` with an argument list (never a shell), one job at a time, timeouts. Requests that run something use POST with a CSRF token and an Origin check. Progress saved in `.lab/progress.json`.
3. **Lab controls.** Start incidents, `lab-up`, reset (with confirmation), live output.
4. **Browser tests.** Playwright and axe accessibility checks, as in the-last-sysadmin.

## Security rules (keep them in every phase)

- The forwarded port stays **private**. Never switch it to Public: from phase 2 the dashboard can run scripts.
- Listen on 127.0.0.1 only (`server.js` refuses other addresses unless `DASHBOARD_ALLOW_REMOTE=1`).
- No inline scripts or styles; nothing loaded from other sites.
- No npm runtime dependencies. If one is ever needed, pin it and review it like any other supply-chain change (ticket 06).
