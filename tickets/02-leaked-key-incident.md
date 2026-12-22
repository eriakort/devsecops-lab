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

   <details><summary>Why this step</summary>

   `gitleaks dir` only sees files as they are now. A secret that was committed and then "removed" is invisible to a directory scan and still fully present in history.
   </details>

2. Identify: the key ID, the commit that introduced it, the author, and when.
   (`git log --all --oneline`, `git show <commit>`)

   <details><summary>Why this step</summary>

   Containment and investigation need facts: which key, introduced when, by whom, on which branch. Vague "there was a key" is not an incident report.
   </details>

3. Explain why "I removed it in the next commit" does **not** fix anything.

   <details><summary>Why this step</summary>

   Git history is append-only from an attacker's point of view. Anyone who cloned or fetched the repo between those commits has the key. Removing the line does not un-leak it.
   </details>

4. Write `reports/02-leaked-key.md` with:
   - **Summary**: what happened, in two sentences
   - **Evidence**: key ID, commit hash, author, branch
   - **Containment**: what you would do *right now* with the cloud provider
   - **Investigation**: how you'd find out whether the key was misused
   - **Prevention**: how to stop this happening again

   <details><summary>Why this step</summary>

   Order matters in a real incident: revoke and rotate first (containment), then look at logs (investigation), then stop the next one (prevention). The report is the habit.
   </details>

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
