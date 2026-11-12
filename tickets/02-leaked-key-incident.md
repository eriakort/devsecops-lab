# Ticket 02: INCIDENT: possible cloud key leak

**Start the simulation first:**
```bash
./incidents/02-leaked-key.sh
```

**From:** Automated alert → on-call (you)
**Priority:** 🔴 Critical

> A secret-scanning alert fired on branch `feature/s3-export`. The developer says "it's fine, I removed it in the next commit". Investigate, decide what needs to happen, and write the incident report.

## Objectives

1. Find the leak. Scan the **whole git history** of all branches, not just the current files:
   ```bash
   gitleaks git . -v --log-opts="--all"
   ```
2. Identify: the key ID, the commit that introduced it, the author, and when.
   (`git log --all --oneline`, `git show <commit>`)
3. Explain why "I removed it in the next commit" does **not** fix anything.
4. Write `reports/02-leaked-key.md` with:
   - **Summary**: what happened, in two sentences
   - **Evidence**: key ID, commit hash, author, branch
   - **Containment**: what you would do *right now* with the cloud provider
   - **Investigation**: how you'd find out whether the key was misused
   - **Prevention**: how to stop this happening again

> **Do not push the `feature/s3-export` branch.** The key is fake, but GitHub's push protection may block it anyway. Seeing that happen is a lesson in itself, but it's not needed.

## Check

```bash
./scripts/check.sh 02
```

<details><summary>Hint: containment & investigation for an AWS key</summary>

Containment: **deactivate/revoke** the access key in IAM immediately, then **rotate** (create a replacement and store it in a secret manager). Investigation: search **CloudTrail** logs for any API calls made with that key ID since the commit time, especially from unfamiliar IPs or regions. Also check billing for unexpected resources (crypto-mining is a common way leaked keys get abused).
</details>

<details><summary>Hint: prevention ideas</summary>

A pre-commit hook running gitleaks; secret scanning in CI (ticket 06); GitHub push protection; short-lived credentials (for example OIDC from CI to the cloud) instead of long-lived keys.
</details>
