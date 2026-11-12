# Ticket 04: The container image is a liability

**From:** Platform team
**Priority:** High

> The ShopFast image is huge, runs as root, ships with debugging tools, and our scanner says it has hundreds of vulnerabilities. Rebuild it properly.

## Objectives

1. Build and scan the current image:
   ```bash
   docker build -t shopfast:before app/
   docker images shopfast            # note the SIZE
   trivy image shopfast:before --severity HIGH,CRITICAL
   docker history shopfast:before    # look closely at the ENV line...
   ```
2. Rewrite `app/Dockerfile` so that:
   - it uses a **small, supported** base image (Python 3.8 is end-of-life)
   - it contains **no secrets** (not in `ENV`, not in copied files)
   - it installs **only what the app needs** (no vim, curl or netcat)
   - it runs as a **non-root user** with a numeric UID
   - it copies only the files it needs
3. Add `app/.dockerignore`.
4. Compare: size before vs after, and vulnerability count before vs after. Record both in `reports/04-image.md`.

## Check

```bash
./scripts/check.sh 04
```

<details><summary>Hint: base image</summary>

`python:3.12-slim` is a good balance for learning. More advanced options: distroless images or Chainguard images. In production, also pin by digest (`image@sha256:...`) so the tag can't silently change underneath you.
</details>

<details><summary>Hint: non-root user</summary>

```dockerfile
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin appuser
USER 10001
```
Use the **number**, not the name. Kubernetes can only verify `runAsNonRoot` when the UID is numeric.
</details>

<details><summary>Hint: why do vim/netcat matter?</summary>

Every extra tool is something an attacker can use after breaking in (netcat is a classic for reverse shells), and extra packages mean extra CVEs. The app only needs `ping` for its `/ping` endpoint.
</details>

After this ticket, run `./scripts/lab-up.sh` to deploy the new image.
