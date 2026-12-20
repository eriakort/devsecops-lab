# Solutions (spoilers!)

Try each ticket properly first. When you do look, read the **why**, not just the code.

The `files/` folder mirrors the repo layout with fully fixed versions. To compare your version with the solution:
```bash
diff -u app/Dockerfile solutions/files/app/Dockerfile
```

| Ticket | Solution files | Key idea |
|---|---|---|
| 01 | `files/app/config.py`, `/admin` in `files/app/app.py` | Secrets come from the environment; fail closed when they're missing; a committed secret is compromised, so rotate it |
| 02 | (report) see below | Git history is forever; revoke + rotate first, then investigate |
| 03 | `files/app/requirements.txt` | Remove unused dependencies, upgrade the rest, re-test |
| 04 | `files/app/Dockerfile`, `files/app/.dockerignore` | Slim base, no secrets, minimal packages, numeric non-root USER |
| 05 | `files/app/app.py` | Parameterised SQL; no shell plus input validation; delete debug features |
| 06 | `files/.github/workflows/security.yml` | Gates on every PR; SHA-pinned actions; tools verified against hashes pinned in the repo; new commits scanned for secrets; least-privilege token |
| 07 | `files/k8s/shopfast.yaml` | securityContext, limits, Secret, fixed tag, Pod Security Admission `restricted` |
| 08 | `files/k8s/shopfast.yaml` | No RBAC at all for an app that doesn't use the API; no token mounted |
| 09 | `files/k8s/networkpolicy.yaml` | Default deny, then allow exactly what's needed |
| 10 | `files/policies/kyverno-policies.yaml` | The cluster rejects insecure workloads by itself |
| 11 | (report) see below | Preserve evidence before you delete |

## Ticket 01: notes

gitleaks flags `API_TOKEN` (high-entropy string) but may **miss** `DB_PASSWORD = "Wint3r-Is-C0ming-2024!"`. Human-chosen passwords don't look random enough for entropy-based rules. Lesson: scanners reduce risk; they don't prove absence. Code review still matters.

Applying the solution: `cp solutions/files/app/config.py app/` and update `/admin` as in `files/app/app.py`.

## Ticket 05/06: the `0.0.0.0` semgrep finding

Semgrep flags `app.run(host="0.0.0.0")` as "could expose the server publicly". On a laptop that's a fair warning. Inside a container, though, the app *must* listen on all interfaces or nothing can reach it. The solution reads the bind address from a `HOST` environment variable (default `127.0.0.1`), and the Dockerfile sets `HOST=0.0.0.0`. Lesson: scanner findings need **context**. Sometimes the right fix is to restructure the code, and sometimes it is a documented suppression (`# nosemgrep: <rule-id>` plus a comment explaining why).

## Ticket 06: notes

**Two secret scans, not one.** `gitleaks dir` only sees the files as they are now, so it misses a secret that was committed and then "removed" in the next commit (exactly ticket 02). The workflow therefore also runs `gitleaks git` over the commits that the push or pull request adds. It does not scan the *whole* history: the commits from before ticket 01 still contain the old password and token, so a full-history scan would fail on every run. Those secrets were rotated in ticket 01; the gate's job is to stop *new* ones. (Alternative: record the known old findings in a `.gitleaksignore` baseline and scan everything.)

**Where the expected hash comes from matters.** Checking a download against the release's own `checksums.txt` only proves the file wasn't corrupted on the way. In the March 2026 Trivy attack the attackers published a malicious *release* (v0.69.4), and a release can carry a matching checksums file. A SHA-256 written into your repo only changes when someone reviews and commits a new value. When you upgrade, take the new hash from the official release and, where the project signs its releases, verify the signature first.

## Ticket 02: model report outline

- **Summary:** An AWS access key was committed to `feature/s3-export` by Sam Dev and "removed" in a follow-up commit. The key remains in git history and must be treated as compromised.
- **Evidence:** key ID `AKIA…` (from gitleaks), commit `<hash>` ("Add S3 export job"), author, timestamp, branch.
- **Containment:** deactivate the key in IAM immediately; create a replacement and store it in a secret manager; update consumers.
- **Investigation:** CloudTrail lookup for the key ID from the commit time onwards: unusual regions, IPs, `RunInstances`, IAM changes; check billing; check whether the branch was ever pushed or forked.
- **Prevention:** pre-commit gitleaks hook; CI secret scanning on full history; push protection; prefer short-lived credentials (OIDC) over static keys.
- Optional cleanup: rewrite history (`git filter-repo`), but only *after* rotation, because rewriting doesn't un-leak anything.

## Ticket 07/08: applying the solution manifest

```bash
kubectl delete clusterrolebinding shopfast-admin   # apply never deletes removed objects
kubectl -n shopfast delete deploy shopfast payments # avoid conflicts with the old pods
cp solutions/files/k8s/*.yaml k8s/
./scripts/lab-up.sh
```

## Ticket 11: model approach

1. `kubectl get pods -A` shows `monitoring/node-metrics-agent`, a busybox image with `POOL_URL=stratum+tcp://…` and miner-like logs.
2. Evidence:
   ```bash
   mkdir -p reports/11-evidence
   kubectl -n monitoring get deploy,rs,pods -o yaml > reports/11-evidence/workload.yaml
   kubectl -n monitoring logs deploy/node-metrics-agent > reports/11-evidence/logs.txt
   kubectl -n monitoring get events --sort-by=.lastTimestamp > reports/11-evidence/events.txt
   ```
3. `kubectl -n monitoring delete deploy node-metrics-agent` (then decide whether the whole namespace should go).
4. Report: likely root causes include over-privileged credentials (ticket 08), a leaked credential (ticket 02), or CI compromise (ticket 06). In real life you'd confirm from the API server **audit logs**.
