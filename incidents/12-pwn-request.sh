#!/usr/bin/env bash
# SIMULATION for ticket 12: what a malicious pull-request TITLE does to lab/ci/docs-preview.yml.
#
# GitHub replaces ${{ ... }} expressions with their values BEFORE the shell reads the run:
# script. This simulation does the same text substitution for the pull-request title, then runs
# ONLY the resulting `echo` commands, in a throwaway shell, with a FAKE token. Every other
# command (pip, python, gh) is shown but not run. Nothing leaves your codespace.
#
#   ./incidents/12-pwn-request.sh                       # the attacker's title
#   ./incidents/12-pwn-request.sh 'docs: fix typo'      # an honest title
#   ./incidents/12-pwn-request.sh "$TITLE" path/to/workflow.yml
set -euo pipefail
cd "$(dirname "$0")/.."

ATTACK='docs: fix typo"; echo "[attacker] this command came from the PR title. Bot token: $SHOPFAST_BOT_TOKEN"; echo "'
TITLE="${1:-$ATTACK}"
WF="${2:-lab/ci/docs-preview.yml}"
[ -f "$WF" ] || { echo "No workflow at $WF" >&2; exit 1; }

python3 - "$WF" "$TITLE" <<'PY'
import re, subprocess, sys

wf, title = sys.argv[1], sys.argv[2]
lines = open(wf, encoding="utf-8").read().splitlines()
FAKE = {"secrets": "lab-fake-token-0000", "number": "4242"}

def expand(text):
    """Textual ${{ }} substitution, as GitHub does before the shell runs."""
    def one(m):
        expr = m.group(1).strip()
        if expr == "github.event.pull_request.title": return title
        if expr.startswith("secrets."): return FAKE["secrets"]
        if expr.endswith(".number"): return FAKE["number"]
        return "<" + expr + ">"
    return re.sub(r"\$\{\{(.*?)\}\}", one, text)

# Steps: blocks that start with "- " inside jobs.<job>.steps
steps, cur = [], None
for ln in lines:
    if re.match(r"^\s{4,}- ", ln):
        cur = [ln]; steps.append(cur)
    elif cur is not None:
        cur.append(ln)

trigger = next((l.strip() for l in lines if re.match(r"^\s{2}(pull_request_target|pull_request|push|workflow_run|issues|issue_comment)\s*:", l)), "?")
print(f"Workflow: {wf}   trigger: {trigger.rstrip(':')}")
print(f"PR title: {title}\n")

ran_attack = False
for st in steps:
    text = "\n".join(st)
    name = re.search(r"name:\s*(.+)", text)
    env, runs, mode, indent = {}, [], None, 0
    for ln in st:
        s = ln.strip()
        if re.match(r"^(- )?env:\s*$", s): mode, indent = "env", len(ln) - len(ln.lstrip()); continue
        m = re.match(r"^(- )?run:\s*(.*)$", s)
        if m:
            if m.group(2) in ("|", ">", "|-", ">-"): mode, indent = "run", len(ln) - len(ln.lstrip()); continue
            runs.append(m.group(2)); mode = None; continue
        cur_indent = len(ln) - len(ln.lstrip())
        if mode == "env" and cur_indent > indent and ":" in s:
            k, v = s.split(":", 1); env[k.strip()] = expand(v.strip()); continue
        if mode == "run" and (cur_indent > indent or not s):
            if s: runs.append(s)
            continue
        mode = None
    if not runs: continue
    print(f"== step: {name.group(1).strip() if name else '(unnamed)'}")
    for raw in runs:
        cmd = expand(raw)
        print(f"   script line : {raw}")
        if cmd != raw: print(f"   shell gets  : {cmd}")
        if cmd.lstrip().startswith("echo"):
            out = subprocess.run(["bash", "-c", cmd], env=dict({"PATH": "/usr/bin:/bin"}, **env), capture_output=True, text=True)
            for o in (out.stdout + out.stderr).splitlines():
                print(f"   output      : {o}")
                if o.startswith("[attacker]"): ran_attack = True
        else:
            print("   (not run in this simulation)")
    print()

if ran_attack:
    print("RESULT: the title was executed as a command, with the bot token in its environment.")
    print("        In a real pull_request_target run, the attacker now owns that token.")
else:
    print("RESULT: the title was treated as data. Nothing from it ran as a command.")
PY
