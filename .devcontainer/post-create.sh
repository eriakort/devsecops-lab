#!/usr/bin/env bash
# Installs the lab's security tools at PINNED versions and verifies each download
# against a SHA-256 hash that is written down HERE, in this repo. (Pinning + verifying
# is itself a DevSecOps habit: see ticket 06.)
#
# Why not just check the release's own checksums.txt? Because it comes from the same
# place as the binary. If an attacker can publish a malicious release (as happened to
# Trivy v0.69.4 in March 2026), they publish a matching checksums.txt too. A hash
# recorded in your repo only changes when someone reviews and commits a new one.
#
# To upgrade a tool: change its version AND its hash. Get the hash from the official
# release (and, where the project offers it, verify the release's signature first).
set -euo pipefail

KIND_VERSION="v0.33.0"
KIND_SHA256="aee6151561422756b764a4ae28e7f44cda5af5a9eead3cc9985112b1de8d8e0d"   # kind-linux-amd64
GITLEAKS_VERSION="8.30.1"
GITLEAKS_SHA256="551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb" # gitleaks_8.30.1_linux_x64.tar.gz
TRIVY_VERSION="0.75.0"
TRIVY_SHA256="c6e65abddb348e25f10549df887045629cf28cc72453cd1c63acb717316b3f3f"    # trivy_0.75.0_Linux-64bit.tar.gz
SEMGREP_VERSION="1.190.0"
COSIGN_VERSION="v3.1.7"
COSIGN_SHA256="51c91de4d1a42872db0067b48518175e8cb08f6c1d53c21bdc8cb1c552f53afe" # cosign-linux-amd64

# fetch_verified <url> <expected-sha256>: download the file and stop if the hash differs
fetch_verified() {
  local url="$1" sha="$2" file
  file="$(basename "$url")"
  curl -fsSL -o "$file" "$url"
  echo "${sha}  ${file}" | sha256sum -c -
}

tmp="$(mktemp -d)"
cd "$tmp"

echo ">> kind ${KIND_VERSION}"
fetch_verified "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-amd64" "$KIND_SHA256"
sudo install -m 0755 kind-linux-amd64 /usr/local/bin/kind

echo ">> gitleaks ${GITLEAKS_VERSION}"
fetch_verified "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" "$GITLEAKS_SHA256"
tar xzf "gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" gitleaks
sudo install -m 0755 gitleaks /usr/local/bin/gitleaks

echo ">> trivy ${TRIVY_VERSION}"
fetch_verified "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz" "$TRIVY_SHA256"
tar xzf "trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz" trivy
sudo install -m 0755 trivy /usr/local/bin/trivy

echo ">> semgrep ${SEMGREP_VERSION} (pip, version pinned)"
pip install --quiet --user "semgrep==${SEMGREP_VERSION}"

echo ">> cosign ${COSIGN_VERSION}"
fetch_verified "https://github.com/sigstore/cosign/releases/download/${COSIGN_VERSION}/cosign-linux-amd64" "$COSIGN_SHA256"
sudo install -m 0755 cosign-linux-amd64 /usr/local/bin/cosign

cd - >/dev/null
rm -rf "$tmp"

echo ">> zizmor + uv (pip, hash pinned: .devcontainer/tools-requirements.txt)"
pip install --quiet --user --require-hashes --only-binary :all: -r .devcontainer/tools-requirements.txt

chmod +x scripts/*.sh incidents/*.sh

echo
echo "Tools installed. Next step: run  ./scripts/lab-up.sh  then open tickets/00-orientation.md"
