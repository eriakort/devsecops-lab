# DevSecOps Lab: ShopFast

A practice environment that runs in your browser. You join the fictional company **ShopFast** as its first DevSecOps engineer. The app, its container image, its Kubernetes deployment and its pipeline were all built in a hurry, and they are full of real-world security mistakes. You work through **tickets** to find and fix them, and handle **simulated incidents** along the way.

> ⚠️ The app in `app/` is **intentionally vulnerable**. Run it only inside this lab. Every "secret" in this repo is fake.

## What you'll practise

| Area | Tools | Tickets |
|---|---|---|
| Secret detection & incident response | gitleaks, git | 01, 02 |
| Dependency & image scanning | Trivy | 03, 04 |
| Container hardening | Docker | 04 |
| Code scanning (SAST) | Semgrep | 05 |
| Pipeline security, supply chain | GitHub Actions | 06 |
| Kubernetes workload hardening | kubectl, Pod Security | 07 |
| RBAC / least privilege | kubectl auth can-i | 08 |
| Network segmentation | NetworkPolicy | 09 |
| Policy as code | Kyverno | 10 |
| Runtime incident handling | kubectl | 11 |
| CI/CD attacks: pwn requests, template injection | zizmor, GitHub Actions | 12 |
| Malicious packages: lock files, hashes, cooldowns | pip, uv | 13 |
| Vulnerability response: SBOM, VEX, EU Cyber Resilience Act | Trivy, OpenVEX | 14 |
| Image signing & verification | Cosign, Kyverno | 16 |
| Runtime threat detection | Falco | 17 |
| Dynamic application security testing | ZAP / Nuclei | 18 |
| Infrastructure as code scanning | Trivy config | 19 |
| External secrets management | External Secrets Operator | 20 |
| CI/CD on a real app | GitHub Actions, npm, Trivy | 21 |
| Threat modeling | STRIDE | 22 |
| Provenance & short-lived credentials | Cosign attest, GitHub OIDC | 23 |
| Portfolio write-up | - | 15 |

## Getting started (browser only)

1. Make your own copy: on this repo's GitHub page, click **Use this template → Create a new repository**. Your copy is where your fixes, reports and commit history live (your portfolio, ticket 15), and where ticket 06's pipeline runs.
2. In **your** copy, click **Code → Codespaces → Create codespace on main**.
   - Pick a machine with **at least 2 cores / 8 GB RAM**.
   - Codespaces has a free monthly allowance for personal accounts. Check your remaining hours under GitHub **Settings → Billing**. **Stop the codespace when you're done** (it also stops on its own after a period of inactivity).
3. Wait for setup to finish. The first time takes a few minutes while it installs tools.
4. In the terminal, run:
   ```bash
   ./scripts/lab-up.sh
   ```
5. Open `tickets/00-orientation.md` and begin, or read the tickets in the **lab dashboard** (below).

**Without Codespaces:** the same dev container runs on your own computer with Docker and VS Code (**Dev Containers: Clone Repository in Container Volume**), with no usage limits. Give Docker at least 2 CPUs and 8 GB of memory. (Not tested outside Codespaces yet: please open an issue if setup fails.)

## Lab dashboard

The codespace also starts a small dashboard that shows every ticket, runs its check and its incident simulation with one click, marks which tickets pass, has a **terminal** for common allow-listed commands, and has **Lab controls** to start, rebuild or reset the cluster with live output. It opens in the editor's preview panel; you can also open it from the **PORTS** tab ("Lab dashboard", port 4173). The port is **private**: only you can open it. Keep it that way, because the dashboard can run the lab's scripts.

Every button runs exactly the same script as the terminal command shown next to it, one job at a time. Check results are kept in `.lab/progress.json`. Deleting the cluster asks you to type `reset` first.

```bash
./scripts/dashboard.sh status     # is it running?
./scripts/dashboard.sh restart    # restart it (log: .lab/dashboard.log)
```

**Read the tickets without a codespace:** a read-only copy of the dashboard is online at <https://eriakort.github.io/devsecops-lab/dashboard/>. It shows every ticket and its commands; checks, incidents, the terminal and lab controls only run in your codespace.

**Easy way back to your Codespace:** from the read-only copy click **Open my Codespaces**, pick the one for this lab, then open the **Lab dashboard** from the Ports tab (port 4173). That version has the terminal and can run checks.

How it is built, and the security rules it follows: [`dashboard/README.md`](dashboard/README.md).

## How a ticket works

Each ticket has: **the situation** (written like a real work request) → **your objectives** → **hints** (hidden; open them only when you're stuck) → **how to check your work**:

```bash
./scripts/check.sh 03      # checks ticket 03
```

Fully worked answers are in `solutions/`. Try hard first: struggling is where the learning happens. Write your notes and reports in `reports/`.

## Useful commands

```bash
./scripts/lab-up.sh        # (re)build the image and (re)deploy everything
./scripts/lab-reset.sh     # delete the cluster completely (your files are kept)
kubectl get pods -A        # what is running?
```

## Suggested pace

Roughly one ticket per study session (1–2 hours). Commit your work after each ticket. Your commit history and `reports/` folder become your portfolio (ticket 15).

If you are new to this, do these first: **00** (see the system) → **01** (secrets) → **05** (injection) → **06** (gates in CI) → **07** (harden the pod). Then take incidents (02, 11, 12) and the rest in any order. Ticket 21 applies the CI lessons to your own bible-adventures repo. Ticket 22 is a good pause-and-think after you have fixed a few things.

## Going further after this lab

Tickets 16–23 already cover signing, runtime detection, DAST, IaC, external secrets, a real CI pipeline, threat modeling, and provenance. After that:

- **Kubernetes Goat** — more attack scenarios on a kind cluster like this one.
- **CKS** (Certified Kubernetes Security Specialist). Tickets 07–10 and 16–17 cover a good part of the syllabus.
- **SLSA** and keyless signing (Fulcio/Rekor) if you want to go past the lab’s key-pair Cosign flow.
- A real cloud account with GitHub OIDC (ticket 23’s pattern) instead of the lab’s paper exercise.

## Licence and security

MIT licence, see [`LICENSE`](LICENSE). The lab is vulnerable on purpose; [`SECURITY.md`](SECURITY.md) explains what is and isn't a real security problem, and how to report one.
