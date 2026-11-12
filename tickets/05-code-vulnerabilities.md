# Ticket 05: Bug bounty report: injection flaws

**From:** External security researcher (via bug bounty)
**Priority:** 🔴 Critical

> Hi, I found that `/products?q=` lets me see hidden products, and `/ping?host=` lets me run commands on your server. Also, `/debug/env` shows your environment variables. Please fix.

## Objectives

1. **Reproduce first.** Never fix what you haven't confirmed. With the port-forward running (see ticket 00):
   ```bash
   curl -G localhost:8080/products --data-urlencode "q=' OR 1=1 --"
   curl -G localhost:8080/ping --data-urlencode "host=127.0.0.1; id"
   curl localhost:8080/debug/env
   ```
   What user does `id` say you are? Why is that bad? (If you already finished ticket 04, it's no longer root. That's defence in depth in action.)
2. Run a static analysis (SAST) scanner and see whether it finds the same problems:
   ```bash
   semgrep scan --config p/python --config p/flask app/
   ```
3. Fix all three issues in `app/app.py`, and turn off Flask debug mode.
4. In `reports/05-injection.md`, explain each bug's **root cause** in one sentence and how your fix removes it.

## Check

```bash
./scripts/check.sh 05
```

<details><summary>Hint: SQL injection</summary>

Never build SQL by joining strings with user input. Use a **parameterised query**: `conn.execute("... LIKE ?", ("%" + q + "%",))`. The database then treats `q` as data, never as SQL.
</details>

<details><summary>Hint: command injection</summary>

`shell=True` means a shell reads your string, so `;`, `&&` and `|` start new commands. Pass a **list** instead (`["ping", "-c", "1", "--", host]`) with no shell. Also **validate** that `host` looks like a hostname or IP (an allow-list, not a block-list).
</details>

<details><summary>Hint: debug endpoint & debug mode</summary>

Just delete the `/debug/env` route. Flask's `debug=True` enables an interactive debugger that can execute code. It must never run in production.
</details>
