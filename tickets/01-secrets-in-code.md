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
2. Change `app/config.py` so every secret is read from **environment variables** instead of being written in the code.
3. Make sure `/admin` **fails closed**: if no token is configured, nobody gets in.
4. Keep the functional tests passing.
5. In `reports/01-secrets.md`, answer: *the old password is still in git history. Is deleting it from the code enough? What else must happen?*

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
