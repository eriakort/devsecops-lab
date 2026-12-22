# Ticket 01: Passwords in the source code

**From:** Security audit finding
**Priority:** High

> During a code review someone noticed what looks like a real password and token in the repository. Anyone with read access to the repo (or a leaked copy) can see them. Get secrets out of the code.

## Objectives

1. Scan the code with **gitleaks**:
   ```bash
   gitleaks dir app -v
   ```
   Note what it finds, and also what it *misses*. Read `app/config.py` yourself. Is there a secret gitleaks didn't flag? Why might that be?

   <details><summary>Why this step</summary>

   Secret scanners reduce risk; they do not prove absence. High-entropy tokens are easy to flag. A human-chosen password often is not. You scan *and* you read, because both miss different things.
   </details>

2. Change `app/config.py` so every secret is read from **environment variables** instead of being written in the code.

   <details><summary>Why this step</summary>

   A secret in source is already compromised the moment the repo is cloned, forked, or backed up. Environment variables (or a secret store) keep the value out of the file that gets committed.
   </details>

3. Make sure `/admin` **fails closed**: if no token is configured, nobody gets in.

   <details><summary>Why this step</summary>

   Fail open means "if config is missing, allow it." That is how admin panels end up unprotected after a bad deploy. Fail closed means missing config is a denial, not a bypass.
   </details>

4. Keep the functional tests passing.

   <details><summary>Why this step</summary>

   A security fix that breaks the app does not ship. Tests are how you know the change is safe to keep.
   </details>

5. In `reports/01-secrets.md`, answer: *the old password is still in git history. Is deleting it from the code enough? What else must happen?*

   <details><summary>Why this step</summary>

   Deleting a line does not delete history. This question is the bridge to ticket 02: a committed secret must be treated as stolen.
   </details>

## Check

```bash
./scripts/check.sh 01
```

<details><summary>Hint 1: reading environment variables in Python</summary>

`import os` then `os.environ.get("API_TOKEN")`. This returns `None` if the variable isn't set.
</details>

<details><summary>Hint 2: the test "admin requires token" fails after my change</summary>

If `API_TOKEN` is `None` and the request has no header, then `None != None` is `False`. So the code lets the request through! Reject the request when the token isn't configured. `hmac.compare_digest` is the safe way to compare secrets.
</details>

<details><summary>Hint 3: the report question</summary>

Once a secret has been committed, assume it is **compromised**. The fix is to **rotate** it (issue a new one and revoke the old one). Rewriting git history is optional extra cleanup, not the fix.
</details>
