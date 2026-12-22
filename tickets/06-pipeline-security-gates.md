# Ticket 06: Shift left: security gates in CI

**From:** Priya
**Priority:** High

> Great fixes so far, but we'll make the same mistakes again unless the pipeline catches them automatically. Add security checks to CI that block a change if it introduces secrets, vulnerable dependencies or a bad image.

## Background: a real supply-chain attack (2026)

In March 2026, attackers compromised the GitHub Actions of the popular scanner **Trivy** and moved existing version tags to point at malicious code. Pipelines that referenced the action by tag (for example `@v0.x`) ran the attacker's code, which stole CI secrets. Pipelines that pinned the action to a full **commit SHA** were not affected. Read one of these write-ups before you start:

- Aqua Security (Trivy's maintainer): https://www.aquasec.com/blog/trivy-supply-chain-attack/
- Wiz: https://www.wiz.io/blog/trivy-compromised-teampcp-supply-chain-attack

Lesson: **your security tools are part of your supply chain too.**

## Objectives

1. Add a GitHub Actions workflow that runs on every push and pull request.

   <details><summary>Why this step</summary>

   A check you run by hand gets skipped under pressure. A check in CI runs every time, including on the commit you almost didn't review.
   </details>

2. Run gitleaks, semgrep, and trivy in that workflow.

   <details><summary>Why this step</summary>

   These are the three gates from tickets 01, 05, and 03. Putting them in CI means a regression fails the build instead of reaching main.
   </details>

3. Declare least-privilege `permissions:` and pin every action to a full commit SHA.

   <details><summary>Why this step</summary>

   The default token can do more than a scan needs. A floating tag (`@v4`) can be moved. Least privilege and a SHA are how you stop CI itself becoming the attack (ticket 12).
   </details>

4. Push it and confirm the run in the Actions tab.

   <details><summary>Why this step</summary>

   A workflow that has not run is untested. The green (or red) run is the proof the gates work.
   </details>

## Check

```bash
./scripts/check.sh 06
```

<details><summary>Hint: finding the commit SHA for an action</summary>

Open the action's repo on GitHub (e.g. `github.com/actions/checkout`), click **Tags**, pick a release, and copy the full commit hash. Write it as:
```yaml
- uses: actions/checkout@<40-char-sha> # v6.x.x
```
Tools such as Dependabot can keep pinned SHAs up to date for you.
</details>

<details><summary>Hint: running scanners without third-party actions</summary>

You don't need a marketplace action for every tool. Downloading the official release binary, checking its SHA-256 and running it means one fewer third-party dependency. Look at how `.devcontainer/post-create.sh` does it.
</details>

<details><summary>Hint: why a hash in my workflow, and not the release's checksums.txt?</summary>

The checksums file comes from the same release as the binary. If an attacker manages to publish a malicious release (as happened to Trivy v0.69.4 in March 2026), they publish a matching checksums file too. A hash that lives in your repo only changes when someone reviews and commits a new one.
</details>

<details><summary>Hint: the "committed, then removed" secret</summary>

`gitleaks dir` only scans files as they are now. `gitleaks git --log-opts="<base>..<head>"` scans the commits in a range. In a workflow, the base is `github.event.pull_request.base.sha` for a pull request and `github.event.before` for a push. Remember `fetch-depth: 0` on checkout. Why not scan the *whole* history?
</details>

<details><summary>Hint: GitHub Actions minutes</summary>

Private repos get a limited number of free Actions minutes per month. Check **Settings → Billing**. This workflow takes a few minutes per run.
</details>
