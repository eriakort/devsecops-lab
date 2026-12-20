"""Checks for ticket 14 (CVE Monday). Run by scripts/check.sh 14."""
import json
import re
import sys

sys.path.insert(0, "scripts/lib")
import advisories as adv  # noqa: E402
from checklib import check, finish  # noqa: E402

SBOM, VEX, TRIAGE = "reports/14-sbom.cdx.json", "reports/14-vex.json", "reports/14-triage.md"
STATUSES = {"not_affected", "affected", "fixed", "under_investigation"}
K8S_OK_JUSTIFICATIONS = {"vulnerable_code_cannot_be_controlled_by_adversary", "inline_mitigations_already_exist"}


def load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f), None
    except OSError:
        return None, "missing"
    except ValueError as e:
        return None, f"not valid JSON: {e}"


# --- What the right answers are, today --------------------------------------
ver = adv.cluster_version()
check("the lab cluster is running (kubectl version)", ver is not None, "Start it: ./scripts/lab-up.sh")
itsd = adv.locked_version("itsdangerous")
check("app/requirements.txt pins itsdangerous with ==", itsd is not None)

# --- 1. SBOM -------------------------------------------------------------------
sbom, err = load_json(SBOM)
check(f"CycloneDX SBOM at {SBOM}", sbom is not None and sbom.get("bomFormat") == "CycloneDX",
      err or "Expected \"bomFormat\": \"CycloneDX\". Hint 1 has the trivy command.")
if sbom is not None and itsd:
    comps = {(c.get("name", "").lower(), c.get("version")) for c in sbom.get("components", [])}
    check(f"SBOM is up to date (lists itsdangerous {itsd}, as in app/requirements.txt)", ("itsdangerous", itsd) in comps,
          "Regenerate it after every change to app/requirements.txt.")

# --- 2. VEX --------------------------------------------------------------------
vex, err = load_json(VEX)
check(f"OpenVEX document at {VEX}", isinstance(vex, dict) and str(vex.get("@context", "")).startswith("https://openvex.dev/ns"),
      err or "Expected \"@context\": \"https://openvex.dev/ns/v0.2.0\"")
statements = {}
if isinstance(vex, dict):
    for s in vex.get("statements", []):
        v = s.get("vulnerability")
        name = v.get("name") if isinstance(v, dict) else v
        if name:
            statements.setdefault(name, []).append(s)


def judge(vid, rule):
    ss = statements.get(vid, [])
    if not ss:
        check(f"VEX has a statement for {vid}", False)
        return None
    s = ss[-1]
    st = s.get("status")
    problems = []
    if st not in STATUSES:
        problems.append(f"unknown status {st!r}")
    if not s.get("products"):
        problems.append("no products: say which product the statement is about")
    if st == "under_investigation":
        problems.append("still under_investigation: Monday's job is to decide")
    if st == "affected" and not s.get("action_statement"):
        problems.append("affected needs an action_statement (what you are doing about it)")
    if st == "not_affected" and not (s.get("justification") or s.get("impact_statement")):
        problems.append("not_affected needs a justification")
    if not problems:
        problems += rule(s)
    check(f"VEX statement for {vid} is valid and right for the current state ({st})", not problems, "\n".join(problems))
    return st


def k8s_rule(s):
    if ver is None:
        return ["can't judge without the cluster version"]
    st = s.get("status")
    if not adv.k8s_affected(ver):
        return [] if st in ("fixed", "not_affected") else [f"the cluster runs {ver[3]}, which has the fix"]
    if st == "fixed":
        return [f"the cluster runs {ver[3]}: no fix yet (fixed in 1.35.12 / 1.36.8 / 1.37.4)"]
    if st == "not_affected":
        if s.get("justification") not in K8S_OK_JUSTIFICATIONS or not s.get("impact_statement"):
            return ["the vulnerable code is present. not_affected needs a justification of "
                    + " or ".join(sorted(K8S_OK_JUSTIFICATIONS)) + ", AND an impact_statement saying why"]
    return []


def lab_rule(s):
    st = s.get("status")
    if adv.lab_affected(itsd):
        return [] if st == "affected" else [f"app/requirements.txt has itsdangerous {itsd}, which is in the affected range (<2.2.0)"]
    if st == "fixed" or (st == "not_affected" and s.get("justification") in ("vulnerable_code_not_present", "component_not_present")):
        return []
    return [f"itsdangerous {itsd} is not in the affected range: use fixed, or not_affected with vulnerable_code_not_present"]


lab_status = None
if isinstance(vex, dict):
    for vid in adv.K8S_IDS:
        judge(vid, k8s_rule)
    lab_status = judge(adv.LAB_ID, lab_rule)

# --- 3. Triage note and the CRA decision ---------------------------------------
try:
    triage = open(TRIAGE, encoding="utf-8").read()
except OSError:
    triage = None
check(f"triage note at {TRIAGE}", triage is not None)
if triage is not None:
    missing = [a["id"] for a in adv.advisories() if a["id"] not in triage]
    check("triage note covers every advisory in the digest", not missing, "Missing: " + ", ".join(missing))
    check("triage note records the Cyber Resilience Act (CRA) decision", re.search(r"\bCRA\b|Cyber Resilience Act", triage) is not None)
    if adv.lab_affected(itsd):
        check("triage note plans the 24-hour CRA early warning (ShopFast Edge ships an actively exploited vulnerability)",
              re.search(r"24.?h|early warning", triage, re.I) is not None)

finish()
