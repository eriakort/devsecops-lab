"""Checks for ticket 13 (a routine pip install). Run by scripts/check.sh 13, after ensure_venv."""
import configparser
import glob
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, "scripts/lib")
from checklib import check, finish  # noqa: E402

LOG = ".lab/exfil.log"
REPORT = "reports/13-pth-implant.md"
VENV_PY = ".lab/venv/bin/python"
# .pth files that legitimately contain an import line (setuptools ships this one)
ALLOWED_PTH = {"distutils-precedence.pth"}


def norm(name):
    return re.sub(r"[-_.]+", "-", name).lower()


if not os.path.exists(LOG):
    check("incident started (.lab/exfil.log exists)", False,
          "Run ./incidents/13-pth-implant.sh first. Keep .lab/exfil.log: it is your evidence.")
    finish()

# 1. Nothing runs at Python start-up any more
pth_bad = []
for path in glob.glob(".lab/venv/lib/python3*/site-packages/*.pth"):
    if os.path.basename(path) in ALLOWED_PTH:
        continue
    with open(path, encoding="utf-8", errors="replace") as f:
        if any(re.match(r"import[ \t]", line) for line in f):
            pth_bad.append(path)
check("no .pth file in .lab/venv runs code at start-up", not pth_bad, "\n".join(pth_bad))

before = os.path.getsize(LOG)
subprocess.run([VENV_PY, "-c", "pass"], check=False)
check("starting Python no longer writes to .lab/exfil.log", os.path.getsize(LOG) == before)

# 2. The lock file: every requirement pinned with == and a sha256 hash
try:
    raw = open("app/requirements.txt", encoding="utf-8").read()
except OSError:
    raw = ""
entries = [e.split("#")[0].strip() for e in raw.replace("\\\n", " ").splitlines()]
reqs = [e for e in entries if e and not e.startswith("-")]
unlocked = [e.split()[0] for e in reqs
            if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]*(\[[^\]]*\])?==[^\s;]+", e) or "--hash=sha256:" not in e]
check("every requirement in app/requirements.txt is pinned (==) with a sha256 hash",
      reqs and not unlocked,
      ("Not locked: " + ", ".join(unlocked[:8])) if unlocked else "app/requirements.txt has no requirements")

# 3. The venv holds only what the lock file lists
locked = {norm(re.split(r"[=\[;\s]", e, maxsplit=1)[0]) for e in reqs}
r = subprocess.run([VENV_PY, "-m", "pip", "list", "--format", "json", "--disable-pip-version-check"],
                   capture_output=True, text=True)
try:
    installed = {norm(p["name"]) for p in json.loads(r.stdout)}
except ValueError:
    installed = set()
extra = sorted(installed - locked - {"pip", "setuptools", "wheel"})
check("every package in .lab/venv is in app/requirements.txt", installed and not extra,
      ("Not in the lock file: " + ", ".join(extra)) if extra else "could not list the venv's packages")

# 4. pip settings that stop the next one
cfg = configparser.ConfigParser()
try:
    cfg.read("app/pip.conf")
except configparser.Error as e:
    print("         app/pip.conf: " + str(e).splitlines()[0])
get = lambda k: cfg.get("install", k, fallback="").strip()  # noqa: E731
check("app/pip.conf turns on require-hashes in [install]", get("require-hashes").lower() in ("true", "yes", "on", "1"),
      "A one-off 'pip install <name>' should be refused, not just 'pip install -r'.")
m = re.fullmatch(r"P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?)?", get("uploaded-prior-to").upper())
days = (int(m[1] or 0) * 7 + int(m[2] or 0) + int(m[3] or 0) / 24) if m and any(m.groups()) else 0
check("app/pip.conf sets a cooldown of 3+ days (uploaded-prior-to = P7D, for example)", days >= 3,
      "Use a duration such as P7D, not a date: a fixed date goes stale.")

# 5. The report
seen = set()
for line in open(LOG, encoding="utf-8", errors="replace"):
    mm = re.search(r"saw=(\S+)", line)
    if mm and mm[1] != "-":
        seen.update(mm[1].split(","))
try:
    report = open(REPORT, encoding="utf-8").read()
except OSError:
    report = None
check(f"report exists at {REPORT}", report is not None)
if report is not None:
    check("report explains the .pth start-up hook", ".pth" in report)
    check("report names at least one variable the implant saw (from .lab/exfil.log)",
          any(re.search(r"\b" + re.escape(n) + r"\b", report) for n in seen))
    check("report covers rotating/revoking those secrets", re.search(r"revok|rotat", report, re.I) is not None)

finish()
