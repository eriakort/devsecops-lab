#!/usr/bin/env bash
# Automated checker:  ./scripts/check.sh <ticket-number>    e.g.  ./scripts/check.sh 03
# Prints PASS/FAIL for each acceptance criterion in the ticket.
set -uo pipefail
cd "$(dirname "$0")/.."

fails=0
pass() { printf '  \033[32mPASS\033[0m %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m %s\n' "$1"; fails=$((fails+1)); }
warn() { printf '  \033[33mWARN\033[0m %s\n' "$1"; }
check() { local desc="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$desc"; else fail "$desc"; fi; }

tests_pass() { (cd app && python3 -m pytest -q); }
ensure_venv() {
  # Install the app's requirements locally so tests and checks can import it
  if [ ! -d .lab/venv ]; then python3 -m venv .lab/venv; fi
  # shellcheck disable=SC1091
  . .lab/venv/bin/activate
  pip install --quiet -r app/requirements.txt
}

t="${1:-}"
case "$t" in
  01|1)
    echo "Ticket 01 - Secrets in source code"
    check "gitleaks finds no secrets in app/ (current files)" gitleaks dir app --no-banner --exit-code 1
    check "config.py reads values from environment variables" grep -Eq 'os\.(environ|getenv)' app/config.py
    ensure_venv; check "functional tests still pass" tests_pass
    ;;
  02|2)
    echo "Ticket 02 - Leaked cloud key incident"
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
    echo "Ticket 03 - Vulnerable dependencies"
    check "trivy finds no HIGH/CRITICAL vulns in requirements.txt" \
      trivy fs --quiet --scanners vuln --severity HIGH,CRITICAL --exit-code 1 app/requirements.txt
    ensure_venv; check "functional tests still pass" tests_pass
    ;;
  04|4)
    echo "Ticket 04 - Harden the Dockerfile"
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
    echo "Ticket 05 - Vulnerabilities in the code"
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
    echo "Ticket 06 - Security gates in the CI pipeline"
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
    echo "Ticket 07 - Harden the Deployment"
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
for name, ok in checks:
    print(("  \033[32mPASS\033[0m " if ok else "  \033[31mFAIL\033[0m ") + name); bad += (not ok)
raise SystemExit(1 if bad else 0)
EOF
      check "deployment is healthy (all replicas ready)" kubectl -n shopfast rollout status deploy/shopfast --timeout=60s
    fi
    ;;
  08|8)
    echo "Ticket 08 - Least-privilege RBAC"
    sa="system:serviceaccount:shopfast:shopfast"
    check "cluster-admin binding 'shopfast-admin' removed" bash -c "! kubectl get clusterrolebinding shopfast-admin"
    check "SA cannot list secrets cluster-wide" bash -c "[ \"\$(kubectl auth can-i list secrets -A --as=$sa)\" = no ]"
    check "SA cannot read secrets in its own namespace" bash -c "[ \"\$(kubectl auth can-i get secrets -n shopfast --as=$sa)\" = no ]"
    check "SA cannot create pods" bash -c "[ \"\$(kubectl auth can-i create pods -n shopfast --as=$sa)\" = no ]"
    am="$(kubectl -n shopfast get deploy shopfast -o jsonpath='{.spec.template.spec.automountServiceAccountToken}' 2>/dev/null)"
    if [ "$am" = "false" ]; then pass "token not auto-mounted into the pod"; else fail "pod still auto-mounts its service account token (automountServiceAccountToken: false)"; fi
    ;;
  09|9)
    echo "Ticket 09 - Network segmentation"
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
    echo "Ticket 10 - Policy as code (Kyverno)"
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
    echo "Ticket 11 - Cryptominer incident"
    check "evidence saved in reports/11-evidence/" bash -c "ls reports/11-evidence/* >/dev/null"
    check "evidence includes the workload's YAML" bash -c "grep -rqs node-metrics-agent reports/11-evidence/"
    check "evidence includes container logs" bash -c "grep -rqs 'xmr-worker' reports/11-evidence/"
    check "malicious deployment removed" bash -c "! kubectl -n monitoring get deploy node-metrics-agent"
    check "incident report at reports/11-cryptominer.md" test -f reports/11-cryptominer.md
    check "report has a timeline, root cause and prevention" bash -c "grep -iq timeline reports/11-cryptominer.md && grep -iq 'root cause' reports/11-cryptominer.md && grep -Eiq 'prevent|lessons' reports/11-cryptominer.md"
    ;;
  *)
    echo "Usage: ./scripts/check.sh <ticket-number>   (01-11)"; exit 2 ;;
esac

echo
if [ "$fails" -eq 0 ]; then echo "All checks passed. Nice work - commit your changes."; else echo "$fails check(s) failing. Re-read the ticket hints, or peek at solutions/ if stuck."; exit 1; fi
