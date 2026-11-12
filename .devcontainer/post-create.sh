#!/usr/bin/env bash
# Installs the lab's security tools at PINNED versions and verifies each download's
# SHA-256 checksum. (Pinning + verifying is itself a DevSecOps habit: see ticket 06.)
set -euo pipefail

KIND_VERSION="v0.33.0"
GITLEAKS_VERSION="8.30.1"
TRIVY_VERSION="0.75.0"

tmp="$(mktemp -d)"
cd "$tmp"

echo ">> kind ${KIND_VERSION}"
curl -fsSLO "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-amd64"
curl -fsSLO "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-amd64.sha256sum"
sha256sum -c kind-linux-amd64.sha256sum
sudo install -m 0755 kind-linux-amd64 /usr/local/bin/kind

echo ">> gitleaks ${GITLEAKS_VERSION}"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_checksums.txt"
sha256sum -c --ignore-missing "gitleaks_${GITLEAKS_VERSION}_checksums.txt"
tar xzf "gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" gitleaks
sudo install -m 0755 gitleaks /usr/local/bin/gitleaks

echo ">> trivy ${TRIVY_VERSION}"
curl -fsSLO "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz"
curl -fsSLO "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_checksums.txt"
sha256sum -c --ignore-missing "trivy_${TRIVY_VERSION}_checksums.txt"
tar xzf "trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz" trivy
sudo install -m 0755 trivy /usr/local/bin/trivy

echo ">> semgrep (pip)"
pip install --quiet --user semgrep

cd - >/dev/null
rm -rf "$tmp"
chmod +x scripts/*.sh incidents/*.sh

echo
echo "Tools installed. Next step: run  ./scripts/lab-up.sh  then open tickets/00-orientation.md"
