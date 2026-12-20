# Security policy

## Vulnerable on purpose: please don't report these

This repository is a training lab. Much of it is **insecure by design**, and those
weaknesses are the exercises:

- `app/`: the ShopFast app, its old dependencies and its Dockerfile (tickets 01-05)
- `k8s/`, `kind-config.yaml`: the cluster manifests (tickets 07-10)
- `lab/ci/docs-preview.yml`: an inert copy of a vulnerable workflow (ticket 12). It is not in
  `.github/workflows/`, so GitHub never runs it.
- `incidents/`: simulations that plant fake keys, fake malware and a fake cryptominer
- `lab/advisories/`: real and invented advisories (ticket 14)

Every secret, key and token in this repository is **fake**. Scanner alerts (secret scanning,
Dependabot, code scanning) about these files are expected.

The solutions in `solutions/` are meant to be secure. A weakness there is a real bug.

## Please do report these

Real vulnerabilities in the parts that are meant to be safe:

- the lab dashboard (`dashboard/`), which runs the lab's scripts and must only be reachable
  from your own codespace or machine
- the setup, check and incident scripts (`.devcontainer/`, `scripts/`, `incidents/`): for
  example a simulation that does something real, a download that isn't verified, or anything
  that sends data out of your codespace
- this repository's own workflows (`.github/workflows/`)
- the files in `solutions/`

Report privately with **Report a vulnerability** on the repository's **Security** tab
(GitHub private vulnerability reporting). Please don't open a public issue for these.

This is a personal, best-effort project: there is no bug bounty and no guaranteed response time.
