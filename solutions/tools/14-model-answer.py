"""Writes a model answer for ticket 14 that matches the lab's CURRENT state (cluster version,
app/requirements.txt). Used by the lab-selftest workflow. Read it after you've tried the ticket:
a real triage note explains its reasoning, which a script can't do for you.

    python3 solutions/tools/14-model-answer.py      (from the repository root; needs trivy and kubectl)
"""
import datetime
import json
import os
import subprocess
import sys

sys.path.insert(0, "scripts/lib")
import advisories as adv  # noqa: E402

os.makedirs("reports", exist_ok=True)
subprocess.run(["trivy", "fs", "--quiet", "--format", "cyclonedx", "--output", "reports/14-sbom.cdx.json", "app/"], check=True)

ver = adv.cluster_version()
if ver is None:
    sys.exit("The cluster isn't running: ./scripts/lab-up.sh")
itsd = adv.locked_version("itsdangerous")
now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
edge = {"@id": "pkg:oci/shopfast-edge", "subcomponents": [{"@id": f"pkg:pypi/itsdangerous@{itsd}"}]}
cluster = {"@id": f"pkg:golang/k8s.io/kubernetes@{ver[3]}"}

statements = []
for vid in adv.K8S_IDS:
    s = {"vulnerability": {"name": vid}, "products": [cluster]}
    if adv.k8s_affected(ver):
        s.update(status="affected", action_statement=(
            "Upgrade the lab cluster to a fixed release (1.37.4 or later in the 1.37 line). Until then, only "
            "cluster admins may create or change CRDs and Services/Pods, and the audit log is watched for "
            "proxy requests by the garbage collector's service account."))
    else:
        s["status"] = "fixed"
    statements.append(s)
lab = {"vulnerability": {"name": adv.LAB_ID}, "products": [edge]}
if adv.lab_affected(itsd):
    lab.update(status="affected", action_statement="Upgrade itsdangerous to 2.2.0 or later, rebuild and ship ShopFast Edge; rotate SECRET_KEY.")
else:
    lab.update(status="not_affected", justification="vulnerable_code_not_present",
               impact_statement=f"ShopFast Edge ships itsdangerous {itsd}, outside the affected range (<2.2.0).")
statements.append(lab)

with open("reports/14-vex.json", "w", encoding="utf-8") as f:
    json.dump({"@context": "https://openvex.dev/ns/v0.2.0", "@id": "https://shopfast.example/vex/2026-w50",
               "author": "ShopFast security", "timestamp": now, "version": 1, "statements": statements}, f, indent=2)

cra = ("ShopFast Edge ships an actively exploited vulnerability: send the CRA early warning through the "
       "Single Reporting Platform within 24 hours, the notification within 72 hours, and the final report "
       "within 14 days of the fix being available."
       if adv.lab_affected(itsd) else
       "No CRA report: ShopFast Edge does not contain an actively exploited vulnerability. The Kubernetes "
       "CVEs are in infrastructure we operate, not in the product we ship, and are not known to be exploited.")
with open("reports/14-triage.md", "w", encoding="utf-8") as f:
    f.write(f"# CVE Monday, week 50\n\nCluster: {ver[3]}. itsdangerous: {itsd}.\n\n"
            + "".join(f"- {s['vulnerability']['name']}: {s['status']}\n" for s in statements)
            + f"\n## CRA decision\n\n{cra}\n")
print("Wrote reports/14-sbom.cdx.json, reports/14-vex.json, reports/14-triage.md")
