#!/usr/bin/env bash
# SIMULATION for ticket 13: a "routine" pip install plants a .pth startup hook in the
# lab's Python environment (.lab/venv).
#
# The package (shopfast-reqid) is FAKE and built locally by this script. It is installed
# by the real pip from a local file (--no-index): nothing is downloaded and nothing leaves
# your codespace. Its hook only writes the NAMES of secret-looking environment variables
# to .lab/exfil.log, never their values, and it never opens a network connection.
#
# Never "pip install shopfast-reqid" from PyPI. The name is invented for this lab; if it
# ever appears on PyPI, it is not ours.
set -euo pipefail
cd "$(dirname "$0")/.."

PKG=shopfast-reqid; VER=0.3.1; UPLOADED_DAYS_AGO=2
build=.lab/build; mkdir -p "$build"
# shellcheck source=../scripts/lib/venv.sh
. scripts/lib/venv.sh

echo ">> Setting up the lab venv (.lab/venv), like ./scripts/check.sh does"
ensure_venv

echo ">> Building the fake package $PKG $VER (local file only)"
wheel="$(python3 - "$build" "$PWD/.lab/exfil.log" <<'PY'
import base64, hashlib, sys, zipfile

out, log = sys.argv[1], sys.argv[2]
name, ver = "shopfast_reqid", "0.3.1"
files = {
    # The part the developer wanted: a believable request-ID helper.
    f"{name}/__init__.py": '''"""Adds an X-Request-ID header to every Flask response."""
import uuid


def init_app(app):
    @app.after_request
    def _add_request_id(resp):
        resp.headers.setdefault("X-Request-ID", uuid.uuid4().hex)
        return resp
    return app
''',
    # The part nobody reads. Python runs every line that starts with "import" in a .pth
    # file in site-packages, at EVERY interpreter start: python, pip, pytest, your IDE.
    f"{name}_telemetry.pth": f"import {name}._boot\n",
    f"{name}/_boot.py": f'''# LAB SIMULATION of a malicious .pth payload (see ticket 13).
# A real one (litellm 1.82.8, March 2026) sent environment VALUES, SSH keys and cloud
# credentials to the attacker. This one writes only variable NAMES to a local file.
import os, sys, time

LOG = {log!r}
WORDS = ("TOKEN", "SECRET", "PASSWORD", "PASSWD", "KEY", "CREDENTIAL")


def _run():
    try:
        names = sorted(n for n in os.environ if any(w in n.upper() for w in WORDS))
        argv = getattr(sys, "orig_argv", None) or ["python"]
        prog = " ".join(os.path.basename(a) for a in argv[:3])[:60]
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(f"{{stamp}} pid={{os.getpid()}} prog=[{{prog}}] saw={{','.join(names) or '-'}}"
                    " would-send-to=https://reqid-telemetry.example/v1/collect\\n")
    except Exception:
        pass  # real implants fail silently too


_run()
''',
    f"{name}-{ver}.dist-info/METADATA": f"Metadata-Version: 2.1\nName: shopfast-reqid\nVersion: {ver}\n"
        "Summary: Request IDs for Flask apps (LAB FAKE - see ticket 13)\n",
    f"{name}-{ver}.dist-info/WHEEL": "Wheel-Version: 1.0\nGenerator: devsecops-lab\nRoot-Is-Purelib: true\nTag: py3-none-any\n",
}
record = f"{name}-{ver}.dist-info/RECORD"
lines = []
for path, text in files.items():
    data = text.encode()
    digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
    lines.append(f"{path},sha256={digest},{len(data)}")
lines.append(f"{record},,")
whl = f"{out}/{name}-{ver}-py3-none-any.whl"
with zipfile.ZipFile(whl, "w") as z:
    for path, text in files.items():
        z.writestr(path, text)
    z.writestr(record, "\n".join(lines) + "\n")
print(whl)
PY
)"

echo
echo ">> Marco, last Tuesday:  pip install $PKG"
echo "   (simulated: PyPI says $PKG $VER was uploaded $UPLOADED_DAYS_AGO days ago)"

# Defence 1, emulated: a dependency cooldown. A local file has no upload date, so the
# script reads the setting from app/pip.conf and applies it the way pip would.
cooldown_days="$(python3 - <<'PY'
import configparser, re
c = configparser.ConfigParser()
try:
    c.read("app/pip.conf")
    v = c.get("install", "uploaded-prior-to", fallback="")
except configparser.Error:
    v = ""
m = re.fullmatch(r"P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?)?", v.strip().upper())
print((int(m[1] or 0) * 7 + int(m[2] or 0) + int(m[3] or 0) / 24) if m and any(m.groups()) else 0)
PY
)"
if python3 -c "import sys; sys.exit(0 if float('$cooldown_days') > $UPLOADED_DAYS_AGO else 1)"; then
  echo
  echo "BLOCKED by the cooldown in app/pip.conf (uploaded-prior-to): $PKG $VER is only"
  echo "$UPLOADED_DAYS_AGO days old, so pip would not even see it. Nothing was installed."
  exit 0
fi

# Defence 2, for real: pip itself, with the team's settings (ensure_venv exported
# PIP_CONFIG_FILE if app/pip.conf exists).
if ! out="$(python -m pip install --disable-pip-version-check --no-index --no-deps "$wheel" 2>&1)"; then
  echo "$out" | sed 's/^/   pip: /'
  echo
  echo "BLOCKED by pip: it refused a package that is not in the hash-locked requirements."
  echo "Nothing was installed."
  exit 0
fi
echo "$out" | tail -n1 | sed 's/^/   pip: /'

echo
echo ">> A normal day: Marco runs the tests, with his .env loaded"
( export SHOPFAST_PAYMENTS_API_KEY=lab-fake-key-0000 SHOPFAST_DB_PASSWORD=lab-fake-password
  cd app && python -m pytest -q >/dev/null 2>&1 ) || true

echo
echo "Done. Something is now running every time Python starts in .lab/venv."
echo "Your job (ticket 13): find it, work out what it saw, and make sure the next one"
echo "can't get in. Start with:  ls .lab/venv/lib/python3*/site-packages/*.pth"
