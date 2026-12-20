"""Checks for ticket 12 (the docs-preview workflow). Run by scripts/check.sh 12."""
import glob
import json
import re
import shutil
import subprocess
import sys

sys.path.insert(0, "scripts/lib")
from checklib import check, finish  # noqa: E402

WF = "lab/ci/docs-preview.yml"
REPORT = "reports/12-pwn-request.md"

files = sorted(glob.glob("lab/ci/*.yml") + glob.glob("lab/ci/*.yaml"))


def code(path):
    """The workflow without YAML comments, so a comment that names a trigger doesn't count."""
    lines = open(path, encoding="utf-8").read().splitlines()
    return "\n".join(re.sub(r"(^|\s)#.*$", "", line) for line in lines)


text = code(WF) if WF in files else ""

check(f"{WF} still builds the preview (runs docs/build.py)", "docs/build.py" in text,
      "Fix the workflow, don't delete the job: the team still wants previews.")

prt = [f for f in files if re.search(r"\bpull_request_target\b", code(f))]
check("no workflow in lab/ci/ uses the pull_request_target trigger", not prt, "Still there: " + ", ".join(prt))

findings = None
zizmor = shutil.which("zizmor")
if not zizmor:
    check("zizmor is installed", False,
          "Install it (hash pinned): pip install --user --require-hashes --only-binary :all: -r .devcontainer/tools-requirements.txt")
elif files:
    r = subprocess.run([zizmor, "--offline", "--persona", "auditor", "--format", "json", *files],
                       capture_output=True, text=True)
    try:
        findings = json.loads(r.stdout)
    except ValueError:
        check("zizmor ran", False, (r.stderr or "no output").strip()[-500:])


def bad(idents, severities=("Medium", "High")):
    return [f for f in findings
            if f["ident"] in idents and f["determinations"]["severity"] in severities and not f.get("ignored")]


def where(fs):
    out = []
    for f in fs:
        loc = f["locations"][0]
        row = loc["concrete"]["location"]["start_point"]["row"] + 1
        out.append(f'{f["ident"]} at line {row}: {loc["symbolic"].get("annotation", "")}')
    return "\n".join(out)


if findings is not None:
    for label, idents in [
        ("zizmor: no template injection (Medium/High)", ["template-injection"]),
        ("zizmor: no excessive permissions", ["excessive-permissions"]),
        ("zizmor: every action pinned to a commit SHA", ["unpinned-uses"]),
        ("zizmor: checkout does not keep credentials (artipacked)", ["artipacked"]),
        ("zizmor: no dangerous triggers", ["dangerous-triggers"]),
    ]:
        fs = bad(idents)
        check(label, not fs, where(fs))

secret_on_pr = [f for f in files
                if re.search(r"\bpull_request(_target)?\b", code(f)) and "secrets." in code(f)]
check("workflows that run pull-request code use no secrets", not secret_on_pr, "Still there: " + ", ".join(secret_on_pr))

try:
    report = open(REPORT, encoding="utf-8").read()
except OSError:
    report = None
check(f"report exists at {REPORT}", report is not None)
if report is not None:
    check("report explains pull_request_target", "pull_request_target" in report)
    check("report covers revoking/rotating the bot token", re.search(r"revok|rotat", report, re.I) is not None)

finish()
