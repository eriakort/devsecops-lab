# Ticket 03: Our dependencies are ancient

**From:** Priya
**Priority:** High

> A customer's security questionnaire asks whether we scan third-party libraries for known vulnerabilities (CVEs). We don't. Please start, and fix what you find.

## Objectives

1. Scan the dependencies:
   ```bash
   trivy fs --scanners vuln app/requirements.txt
   ```

   <details><summary>Why this step</summary>

   Known vulnerabilities in libraries are public. Scanning tells you which of yours are already in that list, before an attacker uses them.
   </details>

2. Remove anything the app does not use, and upgrade the rest to versions without HIGH/CRITICAL findings. Re-scan until Trivy is clean at that severity.

   <details><summary>Why this step</summary>

   Unused dependencies are pure attack surface. Upgrading is the fix; re-scanning is how you prove the fix worked.
   </details>

3. Keep the functional tests passing.

   <details><summary>Why this step</summary>

   An upgrade that breaks the app will be reverted. Tests are the evidence the new versions still do the job.
   </details>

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
