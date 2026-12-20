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

Create `.github/workflows/security.yml` that runs on every push to `main` and on every pull request, and:

1. Scans for secrets with **gitleaks**
2. Runs the unit tests and **semgrep**
3. Scans dependencies with **trivy fs**, builds the image, then scans it with **trivy image**
4. Fails the build when it finds something serious
5. Declares top-level `permissions: contents: read` (least privilege for the CI token)
6. Pins **every** `uses:` action to a full 40-character commit SHA, with the version in a comment
7. Verifies every tool it downloads against a SHA-256 hash written in **your** workflow (not just the release's own checksums file: ask yourself why)

Then push to GitHub and watch it run in the **Actions** tab. Make it fail on purpose once (for example, add a fake password to `config.py` on a branch and open a pull request) to prove the gate works. Bonus: on another branch, commit a fake key and "remove" it in the next commit, like in ticket 02. Does your gate still catch it?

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
