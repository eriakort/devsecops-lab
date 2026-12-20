# Lab dashboard

A web view of the lab's tickets that runs **inside the codespace** and can run each ticket's check. It follows the conventions of [the-last-sysadmin](https://github.com/eriakort/the-last-sysadmin) (plain JavaScript, no framework or bundler, data separate from code, an allow-list of served files), with one difference: the-last-sysadmin simulates everything in the browser, while this lab runs real tools, so the dashboard needs a small local server.

## Files

| File | What it is |
|---|---|
| `missions.js` | **Data only.** One entry per ticket: section, title, sender, priority, its `check.sh` argument and incident script. The ticket text itself stays in `tickets/*.md`. |
| `markdown-lite.js` | Renders the Markdown subset the tickets use. Escapes all text; `<details>`/`<summary>` are the only tags it takes from the source; links only for http(s) and relative URLs. |
| `runner.js` | **The only code that starts a process.** Its `planFor()` is the complete list of what can run. |
| `progress.js` | The latest check result per ticket, in `.lab/progress.json` (git-ignored, survives rebuilds). |
| `server.js` | Node's built-in modules only (no npm packages). Serves the page and the API below. |
| `public-files.js` | The only files the server will send. |
| `index.html`, `style.css`, `app.js`, `favicon.svg` | The page. `app.js` only fetches data and renders it. Theme from the-last-sysadmin's AI Security trainer, with its own accent colour. |
| `test/*.test.js` | `node --test 'dashboard/test/*.test.js'` (also run by `.github/workflows/dashboard.yml`). |

`test/missions.test.js` checks `missions.js` against the tickets (titles, senders, priorities) and against `scripts/check.sh` and `incidents/`, so changing a ticket without updating `missions.js` fails the tests.

## How a check runs

1. **Run check** sends `POST /api/missions/07/check`.
2. The server checks the request (see the security rules below), then asks `runner.js`.
3. `runner.js` looks up ticket 07 in `missions.js` and starts `bash scripts/check.sh 07 --json`: no shell, its own process group, a 15-minute timeout. One job at a time.
4. `check.sh --json` prints one JSON object on stdout; its normal output goes to stderr and is shown as **Output**. Without `--json`, `check.sh` prints exactly what it always did.
5. The page polls `GET /api/jobs/<id>` every second. When the job ends, the result is saved in `.lab/progress.json` and shown as ✓/✗ in the ticket list.

| API | |
|---|---|
| `GET /api/missions`, `GET /api/missions/<id>/ticket` | ticket data and text |
| `GET /api/progress` | latest result per ticket |
| `GET /api/session` | the session token (new on every server start) |
| `POST /api/missions/<id>/check` | run that ticket's check → 202 (started), 409 (another job running), 404 (no check) |
| `GET /api/jobs/current`, `GET /api/jobs/<id>` | job state, result and output |
| `GET /api/health` | is it up |

## Running it

The codespace starts it on every start (`postStartCommand`). By hand:

```bash
./scripts/dashboard.sh start|stop|restart|status|run
```

## Security rules (keep them in every phase)

The dashboard can now run commands, so it is protected like any other app that does: each rule stops a specific attack.

| Rule | Stops |
|---|---|
| The forwarded port stays **private**. Never switch it to Public. | anyone else on the internet reaching it |
| Listens on 127.0.0.1 only (`server.js` refuses other addresses unless `DASHBOARD_ALLOW_REMOTE=1`). | other machines on the network |
| Every request must carry a known `Host`: a loopback name, or this codespace's own forwarded address (built from `CODESPACE_NAME` and `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`), or one listed in `DASHBOARD_ALLOWED_HOSTS`. Others get 421. | DNS rebinding: a web page that points its own domain at 127.0.0.1 |
| `POST` needs an allowed `Origin`, the session token in `X-Lab-Token`, and `Content-Type: application/json` (body ≤ 1 KB). | cross-site request forgery: another site making your browser click **Run** |
| The session token is only readable by the dashboard's own page (no CORS headers). | other sites learning the token |
| What runs comes from `runner.js` + `missions.js` only; the request only names a ticket id. Processes start without a shell. | command injection (ticket 05, again) |
| One job at a time, a timeout that kills the whole process group, capped output. | runaway or overlapping jobs |
| No inline scripts or styles; nothing loaded from other sites (CSP). | injected scripts |
| No npm runtime dependencies. If one is ever needed, pin it and review it like any other supply-chain change (ticket 06). | supply-chain attacks |

If your codespace's address is ever refused (421), the server log (`.lab/dashboard.log`) prints the Host it saw. Add it to `DASHBOARD_ALLOWED_HOSTS` and restart.

**Framing:** the page may be shown in a frame, because the editor's preview panel uses one. That is acceptable while the only action is a check. Phase 3 actions that change things (resetting the lab) must ask for confirmation in a dialog.

## Roadmap

1. ~~**Read-only.** Tickets, sections, commands with a Copy button.~~ Done.
2. ~~**Checks.** `check.sh --json`, `runner.js`, protected API, progress.~~ Done.
3. **Lab controls.** Start incidents, `lab-up`, reset (with confirmation), live output. Each one is a new entry in `runner.js`'s `planFor()`.
4. **Browser tests.** Playwright and axe accessibility checks, as in the-last-sysadmin.
