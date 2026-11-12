# Ticket 03: Our dependencies are ancient

**From:** Priya
**Priority:** High

> A customer's security questionnaire asks whether we scan third-party libraries for known vulnerabilities (CVEs). We don't. Please start, and fix what you find.

## Objectives

1. Scan the Python dependencies:
   ```bash
   trivy fs --scanners vuln app/requirements.txt
   ```
2. Pick one **CRITICAL** or **HIGH** finding and look up its CVE. In `reports/03-dependencies.md` explain in plain words what an attacker could do with it.
3. Look at `app/app.py`. Which libraries in `requirements.txt` does the app **actually use**? Remove the ones it doesn't use. That's the cheapest fix there is.
4. Upgrade the rest to current, fixed versions.
5. Keep the tests passing, and get the scan clean of HIGH/CRITICAL findings.

## Check

```bash
./scripts/check.sh 03
```

<details><summary>Hint: which libraries are used?</summary>

The app imports only `flask` (plus Python's standard library). `requests`, `urllib3` and `pyyaml` are dead weight. Flask needs `werkzeug`, `jinja2` and `itsdangerous`. `pytest` is for the tests.
</details>

<details><summary>Hint: finding current versions</summary>

`pip index versions flask` lists the available versions. Upgrading Flask from 2.x to 3.x is a major version jump. Run the tests to make sure nothing broke.
</details>

**Discussion for your report:** CVE scanners report *known* issues in *versions*. Does a clean scan mean the app is secure? (No, and ticket 05 shows why.)
