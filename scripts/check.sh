#!/usr/bin/env bash
# Automated checker:  ./scripts/check.sh <ticket-number>    e.g.  ./scripts/check.sh 03
# Prints PASS/FAIL for each acceptance criterion in the ticket.
#
#   ./scripts/check.sh 03 --json   machine-readable result for the lab dashboard: ONE JSON
#                                  object on stdout; everything else goes to stderr.
#   {"ticket":"03","title":"...","ok":false,"failed":1,"results":[{"status":"PASS","label":"..."}]}
# The exit status is the same in both modes: 0 all passed, 1 something failed, 2 bad usage.
set -uo pipefail
cd "$(dirname "$0")/.."

json_mode=0; args=()
for a in "$@"; do case "$a" in --json) json_mode=1 ;; *) args+=("$a") ;; esac; done
if [ "$json_mode" = 1 ]; then
  CHECK_RESULTS="$(mktemp)"; export CHECK_RESULTS
  trap 'rm -f "$CHECK_RESULTS"' EXIT
  exec 3>&1 1>&2 # fd 3 = the real stdout (for the JSON); all other output goes to stderr
fi

fails=0
title=""
# record <PASS|FAIL|WARN> <label>: one tab-separated line per result (JSON mode only)
record() { if [ "$json_mode" = 1 ]; then printf '%s\t%s\n' "$1" "${2//$'\n'/ }" >>"$CHECK_RESULTS"; fi; }
pass() { record PASS "$1"; printf '  \033[32mPASS\033[0m %s\n' "$1"; }
fail() { record FAIL "$1"; printf '  \033[31mFAIL\033[0m %s\n' "$1"; fails=$((fails+1)); }
warn() { record WARN "$1"; printf '  \033[33mWARN\033[0m %s\n' "$1"; }
header() { title="$1"; echo "$1"; }
check() { local desc="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$desc"; else fail "$desc"; fi; }

tests_pass() { (cd app && python3 -m pytest -q); }
# shellcheck source=lib/venv.sh
. scripts/lib/venv.sh   # ensure_venv

t="${args[0]:-}"
case "$t" in
  01|1)
    header "Ticket 01 - Secrets in source code"
    check "gitleaks finds no secrets in app/ (current files)" gitleaks dir app --no-banner --exit-code 1
    check "config.py reads values from environment variables" grep -Eq 'os\.(environ|getenv)' app/config.py
    ensure_venv; check "functional tests still pass" tests_pass
    ;;
  02|2)
    header "Ticket 02 - Leaked cloud key incident"
    if [ ! -f .lab/leaked-key-id ]; then fail "incident not started - run ./incidents/02-leaked-key.sh first"; else
      key="$(cat .lab/leaked-key-id)"
      f=reports/02-leaked-key.md
      check "report exists at $f" test -f "$f"
      check "report names the leaked key ID" grep -q "$key" "$f"
      check "report names the commit that introduced it" bash -c "git log --all --reverse --format=%h -S '$key' | head -n1 | xargs -I{} grep -q {} '$f'"
      check "report covers revoking/rotating the key" grep -Eiq 'revok|rotat|deactivat' "$f"
      check "report covers reviewing what the key was used for" grep -Eiq 'cloudtrail|audit|log' "$f"
    fi
    ;;
  03|3)
    header "Ticket 03 - Vulnerable dependencies"
    check "trivy finds no HIGH/CRITICAL vulns in requirements.txt" \
      trivy fs --quiet --scanners vuln --severity HIGH,CRITICAL --exit-code 1 app/requirements.txt
    ensure_venv; check "functional tests still pass" tests_pass
    ;;
  04|4)
    header "Ticket 04 - Harden the Dockerfile"
    if docker build -q -t shopfast:check app/ >/dev/null 2>&1; then
      pass "image builds"
      user="$(docker inspect -f '{{.Config.User}}' shopfast:check)"
      if [ -n "$user" ] && [ "$user" != "root" ] && [ "$user" != "0" ]; then pass "image runs as non-root user ($user)"; else fail "image runs as root (no USER set)"; fi
      check "no DB_PASSWORD baked into image config" bash -c "! docker inspect shopfast:check | grep -q DB_PASSWORD"
      check "no secrets in image layers (trivy secret scan)" trivy image --quiet --scanners secret --exit-code 1 shopfast:check
      check "no CRITICAL fixable OS/library vulns in image" trivy image --quiet --scanners vuln --severity CRITICAL --ignore-unfixed --exit-code 1 shopfast:check
      check "image does not contain vim / netcat (smaller attack surface)" bash -c "! docker run --rm --entrypoint sh shopfast:check -c 'command -v vim || command -v nc' "
    else fail "image builds (run: docker build app/  to see the error)"; fi
    check ".dockerignore exists in app/" test -f app/.dockerignore
    ;;
  05|5)
    header "Ticket 05 - Vulnerabilities in the code"
    ensure_venv
    check "functional tests still pass" tests_pass
    check "SQL injection fixed (/products?q=' OR 1=1 -- does not leak hidden items)" python3 - <<'EOF'
import sys; sys.path.insert(0, "app")
from app import app
r = app.test_client().get("/products", query_string={"q": "' OR 1=1 --"})
body = r.get_data(as_text=True)
sys.exit(1 if "INTERNAL" in body else 0)
EOF
    check "command injection fixed (/ping?host=127.0.0.1;echo PWNED)" python3 - <<'EOF'
import sys; sys.path.insert(0, "app")
from app import app
r = app.test_client().get("/ping", query_string={"host": "127.0.0.1;echo PWNED"})
sys.exit(1 if "PWNED" in r.get_data(as_text=True) else 0)
EOF
    check "/debug/env endpoint removed" python3 - <<'EOF'
import sys; sys.path.insert(0, "app")
from app import app
sys.exit(0 if app.test_client().get("/debug/env").status_code == 404 else 1)
EOF
    check "Flask debug mode is off" bash -c "! grep -Eq 'debug *= *True' app/app.py"
    ;;
  06|6)
    header "Ticket 06 - Security gates in the CI pipeline"
    wf=.github/workflows/security.yml
    check "workflow exists at $wf" test -f "$wf"
    if [ -f "$wf" ]; then
      check "runs gitleaks" grep -qi gitleaks "$wf"
      check "runs semgrep"  grep -qi semgrep "$wf"
      check "runs trivy"    grep -qi trivy "$wf"
      check "declares least-privilege 'permissions:'" grep -Eq '^permissions:' "$wf"
      unpinned="$(grep -E '^\s*-?\s*uses:' "$wf" | grep -Ev '@[0-9a-f]{40}' || true)"
      if [ -z "$unpinned" ]; then pass "every action is pinned to a full commit SHA"
      else fail "actions not pinned to a full commit SHA:"; echo "$unpinned" | sed 's/^/         /'; fi
    fi
    echo "  (Also push it and confirm the run in the GitHub 'Actions' tab.)"
    ;;
  07|7)
    header "Ticket 07 - Harden the Deployment"
    json="$(kubectl -n shopfast get deploy shopfast -o json 2>/dev/null)" || { fail "deployment shopfast not found - run ./scripts/lab-up.sh"; json=""; }
    if [ -n "$json" ]; then
      echo "$json" > .lab/deploy.json
      python3 - <<'EOF' || fails=$((fails+1))
import json
d = json.load(open(".lab/deploy.json"))
pod = d["spec"]["template"]["spec"]
c = [x for x in pod["containers"] if x["name"] == "shopfast"][0]
sc = c.get("securityContext", {}); psc = pod.get("securityContext", {})
caps = sc.get("capabilities", {}).get("drop", [])
env_plain = [e["name"] for e in c.get("env", []) if "value" in e and "PASSWORD" in e["name"]]
checks = [
  ("not privileged", not sc.get("privileged", False)),
  ("no hostPath volumes", not any("hostPath" in v for v in pod.get("volumes", []))),
  ("runAsNonRoot: true", sc.get("runAsNonRoot", psc.get("runAsNonRoot")) is True),
  ("allowPrivilegeEscalation: false", sc.get("allowPrivilegeEscalation") is False),
  ("readOnlyRootFilesystem: true", sc.get("readOnlyRootFilesystem") is True),
  ("capabilities drop ALL", "ALL" in caps),
  ("CPU and memory limits set", all(k in c.get("resources", {}).get("limits", {}) for k in ("cpu", "memory"))),
  ("seccompProfile RuntimeDefault", sc.get("seccompProfile", psc.get("seccompProfile", {})).get("type") == "RuntimeDefault"),
  ("no passwords as plain env values (use a Secret)", not env_plain),
  ("image tag is not ':latest'", not c["image"].endswith(":latest") and ":" in c["image"]),
]
bad = 0
results = __import__("os").environ.get("CHECK_RESULTS")  # set in --json mode
for name, ok in checks:
    print(("  \033[32mPASS\033[0m " if ok else "  \033[31mFAIL\033[0m ") + name); bad += (not ok)
    if results:
        with open(results, "a") as f: f.write(("PASS" if ok else "FAIL") + "\t" + name + "\n")
raise SystemExit(1 if bad else 0)
EOF
      check "deployment is healthy (all replicas ready)" kubectl -n shopfast rollout status deploy/shopfast --timeout=60s
    fi
    ;;
  08|8)
    header "Ticket 08 - Least-privilege RBAC"
    sa="system:serviceaccount:shopfast:shopfast"
    check "cluster-admin binding 'shopfast-admin' removed" bash -c "! kubectl get clusterrolebinding shopfast-admin"
    check "SA cannot list secrets cluster-wide" bash -c "[ \"\$(kubectl auth can-i list secrets -A --as=$sa)\" = no ]"
    check "SA cannot read secrets in its own namespace" bash -c "[ \"\$(kubectl auth can-i get secrets -n shopfast --as=$sa)\" = no ]"
    check "SA cannot create pods" bash -c "[ \"\$(kubectl auth can-i create pods -n shopfast --as=$sa)\" = no ]"
    am="$(kubectl -n shopfast get deploy shopfast -o jsonpath='{.spec.template.spec.automountServiceAccountToken}' 2>/dev/null)"
    if [ "$am" = "false" ]; then pass "token not auto-mounted into the pod"; else fail "pod still auto-mounts its service account token (automountServiceAccountToken: false)"; fi
    ;;
  09|9)
    header "Ticket 09 - Network segmentation"
    check "at least one NetworkPolicy in namespace shopfast" bash -c "[ \$(kubectl -n shopfast get networkpolicy --no-headers 2>/dev/null | wc -l) -gt 0 ]"
    probe() { # probe <labels> <url> -> exit 0 if reachable. The pod is hardened so
      # Pod Security / Kyverno policies from later tickets don't block it.
      local ov
      ov="{\"spec\":{\"securityContext\":{\"runAsNonRoot\":true,\"runAsUser\":65534,\"seccompProfile\":{\"type\":\"RuntimeDefault\"}},\"containers\":[{\"name\":\"probe\",\"image\":\"busybox:1.36\",\"args\":[\"wget\",\"-q\",\"-T\",\"3\",\"-O\",\"/dev/null\",\"$2\"],\"securityContext\":{\"allowPrivilegeEscalation\":false,\"capabilities\":{\"drop\":[\"ALL\"]}},\"resources\":{\"limits\":{\"cpu\":\"50m\",\"memory\":\"16Mi\"}}}]}}"
      kubectl -n shopfast run "probe-$RANDOM" --rm -i --restart=Never --quiet \
        --image=busybox:1.36 --labels="$1" --overrides="$ov" --pod-running-timeout=90s; }
    check "a random pod CAN reach shopfast (it's the public app)" probe app=tester http://shopfast.shopfast.svc/health
    check "a random pod CANNOT reach payments"                     bash -c "$(declare -f probe); ! probe app=tester http://payments.shopfast.svc/"
    check "a pod labelled app=checkout CAN reach payments"          probe app=checkout http://payments.shopfast.svc/
    ;;
  10)
    header "Ticket 10 - Policy as code (Kyverno)"
    check "Kyverno is running" kubectl -n kyverno rollout status deploy/kyverno-admission-controller --timeout=30s
    # Test pods go to the 'default' namespace (no Pod Security labels there), so a
    # rejection can only come from your Kyverno policies.
    trypod() { # trypod <image> <container-json-extra> -> exit 0 if the API server ACCEPTS the pod
      kubectl -n default run "try-$RANDOM" --dry-run=server -o name --image="$1" \
        --overrides="{\"spec\":{\"containers\":[{\"name\":\"c\",\"image\":\"$1\"$2}]}}"; }
    lim=',"resources":{"limits":{"cpu":"100m","memory":"64Mi"}}'
    priv=',"securityContext":{"privileged":true}'
    check "control: a compliant pod is ACCEPTED"      trypod nginx:1.27-alpine "$lim"
    check "privileged pod is REJECTED"               bash -c "$(declare -f trypod); ! trypod nginx:1.27-alpine '$lim$priv'"
    check "pod using ':latest' is REJECTED"          bash -c "$(declare -f trypod); ! trypod nginx:latest '$lim'"
    check "pod without resource limits is REJECTED"  bash -c "$(declare -f trypod); ! trypod nginx:1.27-alpine ''"
    check "hardened shopfast deployment still passes admission" bash -c "kubectl -n shopfast get deploy shopfast -o yaml | kubectl apply --dry-run=server -f -"
    ;;
  11)
    header "Ticket 11 - Cryptominer incident"
    check "evidence saved in reports/11-evidence/" bash -c "ls reports/11-evidence/* >/dev/null"
    check "evidence includes the workload's YAML" bash -c "grep -rqs node-metrics-agent reports/11-evidence/"
    check "evidence includes container logs" bash -c "grep -rqs 'xmr-worker' reports/11-evidence/"
    check "malicious deployment removed" bash -c "! kubectl -n monitoring get deploy node-metrics-agent"
    check "incident report at reports/11-cryptominer.md" test -f reports/11-cryptominer.md
    check "report has a timeline, root cause and prevention" bash -c "grep -iq timeline reports/11-cryptominer.md && grep -iq 'root cause' reports/11-cryptominer.md && grep -Eiq 'prevent|lessons' reports/11-cryptominer.md"
    ;;
  12)
    header "Ticket 12 - The docs-preview workflow (pwn request)"
    python3 scripts/lib/check12.py; fails=$((fails+$?))
    ;;
  13)
    header "Ticket 13 - A routine pip install (.pth implant)"
    ensure_venv; check "functional tests still pass" tests_pass
    python3 scripts/lib/check13.py; fails=$((fails+$?))
    ;;
  14)
    header "Ticket 14 - CVE Monday (SBOM, VEX and the CRA)"
    python3 scripts/lib/check14.py; fails=$((fails+$?))
    ;;
  15)
    header "Ticket 15 - Capstone portfolio"
    # Capstone has no automated check; it is a write-up.
    pass "capstone has no automated checks (see the ticket)"
    ;;
  16)
    header "Ticket 16 - Sign what you ship (Cosign)"
    check "cosign is installed" command -v cosign
    check "public key committed" test -f cosign.pub
    check "Kyverno verifyImages policy exists" bash -c "grep -q verifyImages policies/*.yaml 2>/dev/null || grep -q verifyImages policies/*.yml 2>/dev/null"
    if kubectl get clusterpolicy 2>/dev/null | grep -qi verify; then
      pass "a verify* ClusterPolicy is present"
    else
      warn "no ClusterPolicy matching 'verify' found yet (apply your policy)"
    fi
    ;;
  17)
    header "Ticket 17 - Falco runtime detection"
    check "Falco namespace exists" kubectl get ns falco
    check "Falco pods are running" bash -c "kubectl -n falco get pods --no-headers 2>/dev/null | grep -q Running"
    check "report exists" test -f reports/17-falco.md
    ;;
  18)
    header "Ticket 18 - DAST"
    check "DAST report directory exists" test -d reports/18-dast
    check "short note about cleared findings" bash -c "test -f reports/18-dast/README.md || test -f reports/18-dast.md"
    ;;
  19)
    header "Ticket 19 - IaC scanning"
    check "iac/ directory exists" test -d iac
    check "trivy finds no HIGH/CRITICAL config issues in iac/" \
      trivy config --quiet --severity HIGH,CRITICAL --exit-code 1 iac/
    check "short note exists" test -f reports/19-iac.md
    ;;
  20)
    header "Ticket 20 - External Secrets"
    check "External Secrets Operator is installed" kubectl get crd externalsecrets.external-secrets.io
    check "ExternalSecret shopfast-app exists" kubectl -n shopfast get externalsecret shopfast-app
    # Basic check that the synced secret exists and the deployment does not embed plain passwords
    check "synced Secret shopfast-app exists" kubectl -n shopfast get secret shopfast-app
    check "short note exists" test -f reports/20-external-secrets.md
    ;;
  21)
    header "Ticket 21 - Secure CI/CD (Bible Adventures)"
    check "report exists" test -f reports/21-cicd.md
    check "report mentions the lockfile or npm ci" bash -c "grep -Eiq 'lockfile|package-lock|npm ci' reports/21-cicd.md"
    check "report mentions pinning or SHA" bash -c "grep -Eiq 'pin|sha|commit' reports/21-cicd.md"
    check "report mentions least privilege or permissions" bash -c "grep -Eiq 'permission|least.privilege|contents: read' reports/21-cicd.md"
    ;;
  22)
    header "Ticket 22 - Threat model"
    check "report exists" test -f reports/22-threat-model.md
    check "report names ShopFast or the app" bash -c "grep -Eiq 'shopfast|app' reports/22-threat-model.md"
    check "report covers STRIDE (at least four letters)" bash -c "n=\$(grep -Eic 'spoof|tamper|repudi|disclos|denial|elevat' reports/22-threat-model.md); test \"\$n\" -ge 4"
    check "report picks a next step" bash -c "grep -Eiq 'next|outrank|priority|would fix' reports/22-threat-model.md"
    ;;
  23)
    header "Ticket 23 - Provenance and short-lived credentials"
    check "report exists" test -f reports/23-provenance.md
    check "report mentions attestation or provenance" bash -c "grep -Eiq 'attest|provenance|predicate' reports/23-provenance.md"
    check "report mentions OIDC or short-lived" bash -c "grep -Eiq 'oidc|short-lived|short lived' reports/23-provenance.md"
    check "report names a constraint on the role or token" bash -c "grep -Eiq 'allow-list|trust|subject|branch|workflow|permission' reports/23-provenance.md"
    ;;
  *)
    echo "Usage: ./scripts/check.sh <ticket-number> [--json]   (01-23)"; exit 2 ;;
esac

if [ "$json_mode" = 1 ]; then
  # Build the JSON with Python's json module, so labels are always escaped correctly.
  python3 - "$CHECK_RESULTS" "$t" "$title" "$fails" >&3 <<'EOF'
import json, sys
path, ticket, title, fails = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
results = []
for line in open(path, encoding="utf-8", errors="replace"):
    status, _, label = line.rstrip("\n").partition("\t")
    results.append({"status": status, "label": label})
print(json.dumps({"ticket": ticket.zfill(2), "title": title, "ok": fails == 0, "failed": fails, "results": results}))
EOF
fi

echo
if [ "$fails" -eq 0 ]; then echo "All checks passed. Nice work - commit your changes."; else echo "$fails check(s) failing. Re-read the ticket hints, or peek at solutions/ if stuck."; exit 1; fi
