# shellcheck shell=bash
# ensure_venv: create/update the lab's Python venv (.lab/venv) and activate it.
# Sourced by scripts/check.sh and incidents/13-pth-implant.sh. Run from the repo root.
ensure_venv() {
  if [ ! -d .lab/venv ]; then python3 -m venv .lab/venv; fi
  # shellcheck disable=SC1091
  . .lab/venv/bin/activate
  # pip 26.1+ understands the uploaded-prior-to cooldown (ticket 13). Install the pinned,
  # hash-checked pip first, ignoring app/pip.conf for this one step.
  if [ "$(python -m pip --version 2>/dev/null | cut -d' ' -f2)" != "26.3.1" ]; then
    PIP_CONFIG_FILE=/dev/null python -m pip install --quiet --disable-pip-version-check \
      --require-hashes --only-binary :all: -r scripts/lib/venv-pip.txt
  fi
  # From here on, use the team's pip settings if there are any (ticket 13).
  if [ -f app/pip.conf ]; then export PIP_CONFIG_FILE="$PWD/app/pip.conf"; fi
  python -m pip install --quiet --disable-pip-version-check -r app/requirements.txt
}
