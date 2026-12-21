# Lab dashboard

A web view of the lab that runs **inside the codespace**: the tickets, a button for each ticket's check and simulation, lab controls (start, rebuild, reset), and a **terminal** for allow-listed commands. It follows the conventions of [the-last-sysadmin](https://github.com/eriakort/the-last-sysadmin) (plain JavaScript, no framework or bundler, data separate from code, an allow-list of served files), with one difference: the-last-sysadmin simulates everything in the browser, while this lab runs real tools, so the dashboard needs a small local server.

## Files

| File | What it is |
|---|---|
| `missions.js` | **Data only.** One entry per ticket: section, title, sender, priority, its `check.sh` argument and incident script. The ticket text itself stays in `tickets/*.md`. |
| `markdown-lite.js` | Renders the Markdown subset the tickets use. Escapes all text; `<details>`/`<summary>` are the only tags it takes from the source; links only for http(s) and relative URLs. |
| `runner.js` | **The only code that starts a process.** Its `planFor()` is the complete list of what can run; `PROBES` is the fixed list of read-only commands for the lab status line. |
| `progress.js` | The latest check result per ticket, in `.lab/progress.json` (git-ignored, survives rebuilds). |
| `server.js` | Node's built-in modules only (no npm packages). Serves the page and the API below. |
| `public-files.js` | The only files the server will send. |
| `index.html`, `style.css`, `app.js`, `favicon.svg` | The page. `app.js` only fetches data and renders it. Theme from the-last-sysadmin's AI Security trainer, with its own accent colour. |
| `test/*.test.js` | Unit tests: `node --test 'dashboard/test/*.test.js'`. No install needed. |
| `test/browser/*.test.js` | Browser and accessibility tests (Playwright + axe-core). See **Testing**. |
| `package.json`, `package-lock.json`, `.npmrc` | **Test tooling only**: exact versions, integrity hashes in the lockfile, install scripts disabled. The dashboard itself loads none of it. |

`test/missions.test.js` checks `missions.js` against the tickets (titles, senders, priorities) and against `scripts/check.sh` and `incidents/`, so changing a ticket without updating `missions.js` fails the tests.

## What it can run

| Button | Runs | Timeout |
|---|---|---|
| **Run check** (tickets 01–14) | `bash scripts/check.sh NN --json` | 15 min |
| **Start the simulation** / **Reproduce the attack** / **See the attack** / **Reproduce what happened** (tickets 02, 08, 11, 12, 13) | `bash incidents/<script>.sh` | 5 min |
| **Start the lab** / **Rebuild & redeploy** (Lab controls) | `bash scripts/lab-up.sh` | 30 min |
| **Delete the cluster** (Lab controls, after typing `reset`) | `bash scripts/lab-reset.sh` | 10 min |
| **Terminal** (allow-listed commands only) | the command you type (no shell) | 5 min |

The lab status line runs two read-only commands, cached for 4 seconds: `kind get clusters` and `kubectl --context kind-lab get pods -A`.

### Terminal allow-list

The Terminal page (`#/terminal`) accepts only these base commands, split on whitespace, with no shell metacharacters (`;|&`$(){}<>` etc.):

`kubectl`, `trivy`, `cosign`, `helm`, `kind`, `gitleaks`, `semgrep`, `docker` (read-only subcommands only), `ls`, `cat`, `pwd`, `which`, `echo`, `curl`, `git` (read-only).

Destructive subcommands are refused (`kubectl delete/apply/exec`, `docker rm/run`, `git push/reset`, etc.).

## How a job runs

1. A button sends a POST, for example `POST /api/missions/07/check` or `POST /api/lab/cmd` with `{"command":"kubectl get pods -A"}`.
2. The server checks the request (see the security rules below), then asks `runner.js`.
3. `runner.js` looks the action and ticket up in `planFor()` and starts it: no shell, its own process group, a timeout. **One job at a time** across everything, because all jobs share one cluster and one Docker daemon.
4. For a check, `check.sh --json` prints one JSON object on stdout and its normal output goes to stderr. Without `--json`, `check.sh` prints exactly what it always did. For every other job, the output is simply its stdout and stderr; it counts as done if it exits with status 0.
5. The page polls `GET /api/jobs/<id>?since=N` every second and appends only the new output, so long jobs such as `lab-up` stream live. A check's result is saved in `.lab/progress.json` and shown as ✓/✗ in the ticket list.

If the dashboard server stops while a job runs, the job's processes keep going (as they would in a closed terminal), but the dashboard loses track of them.

| API | |
|---|---|
| `GET /api/missions`, `GET /api/missions/<id>/ticket` | ticket data and text |
| `GET /api/progress` | latest result per ticket |
| `GET /api/session` | the session token (new on every server start) |
| `POST /api/missions/<id>/check` | run that ticket's check |
| `POST /api/missions/<id>/incident` | run that ticket's simulation script |
| `POST /api/lab/up` | `scripts/lab-up.sh` |
| `POST /api/lab/reset` | `scripts/lab-reset.sh`; the body must be `{"confirm":"reset"}` |
| `POST /api/lab/cmd` | run an allow-listed command; body `{"command":"kubectl get pods -A"}` |
| | every POST answers 202 (started), 409 (another job running), 404 (not available for that ticket) |
| `GET /api/lab/status` | cluster running / absent / tools missing, and pod counts |
| `GET /api/jobs/current`, `GET /api/jobs/<id>[?since=N]` | job state, result and output (from character N) |
| `GET /api/health` | is it up |

## Read-only copy on GitHub Pages

<https://eriakort.github.io/devsecops-lab/dashboard/> is the same page without the server, built by `build-static.js` in the Pages workflow (`.github/workflows/jekyll-gh-pages.yml`):

```bash
node dashboard/build-static.js /tmp/site/dashboard owner/repo   # try it locally
```

- It contains the page files plus `data/missions.json` and `data/tickets/<id>.json`: the same data the server's API sends (a test compares them).
- A `<meta name="lab-mode" content="static">` tag makes `app.js` read those files and hide every button that runs something, and the Lab controls. A **Start the lab: make your copy** link takes the reader to `https://github.com/<owner>/<repo>/generate` ("Use this template"), so their work lives in their own repository. An **Open my Codespaces** link goes to `https://github.com/codespaces` so you can resume an existing one.
- GitHub Pages cannot send custom headers, so the server's Content-Security-Policy and Referrer-Policy are added as `<meta>` tags. A browser test checks that an injected inline script is blocked.
- The build deletes and recreates its output folder, so it refuses the repository, any folder above it, and `/`.

## Testing

Both suites run in `.github/workflows/dashboard.yml` on every pull request that touches the dashboard, the tickets, `check.sh` or the incidents.

```bash
node --test 'dashboard/test/*.test.js'      # unit tests: no install needed

cd dashboard
npm ci --ignore-scripts                     # Playwright and axe-core, exactly as locked
npx playwright install chromium             # or: export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chrome
npm run test:browser
```

The browser tests start the **real** server and page, but with a fake process starter: a test decides what a "check" prints and when it ends, so nothing real runs and nothing depends on a cluster. They cover:

- **UI:** navigation, deep links and keyboard use; Copy; Run check with live output, the one-job lock, results, ✓/✗ marks and the score, kept after a reload; incidents; the Lab page with live `lab-up` output, a reset that must be typed, and typed text surviving live updates; a job started elsewhere; a server error; phone width.
- **Accessibility:** axe-core with the WCAG 2.1 A/AA rules on a ticket with hints open, a running incident, check results, the Lab page and phone/200 % zoom widths. Also: every control reachable with Tab with a visible focus ring, and scrolling output/code reachable by keyboard.
- Every page is also checked for console errors and Content-Security-Policy violations. axe is injected through Playwright's `evaluate`, which the page's CSP does not apply to, so the policy under test is exactly the one users get.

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
| What runs comes from `runner.js` + `missions.js` only; the request only names an action and a ticket id. Processes start without a shell. | command injection (ticket 05, again) |
| Deleting the cluster needs `{"confirm":"reset"}`, which the page only sends after you type `reset`. | clickjacking: a hidden frame tricking you into one click |
| One job at a time, a timeout that kills the whole process group, capped output. | runaway or overlapping jobs |
| No inline scripts or styles; nothing loaded from other sites (CSP). | injected scripts |
| No npm runtime dependencies. The test-only tooling is pinned exactly, locked with integrity hashes, installed with `--ignore-scripts`, and updated by Dependabot only after a 7-day cooldown. | supply-chain attacks |

If your codespace's address is ever refused (421), the server log (`.lab/dashboard.log`) prints the Host it saw. Add it to `DASHBOARD_ALLOWED_HOSTS` and restart.
