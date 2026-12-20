"""Shared PASS/FAIL printer for the Python parts of scripts/check.sh.

Each result is printed like the bash checks and, in --json mode (CHECK_RESULTS set),
appended to the results file. Call finish() last: the exit status is the number of
failures (capped at 100), and check.sh adds it to its own count.
"""
import os
import sys

_fails = 0


def _record(status, label):
    path = os.environ.get("CHECK_RESULTS")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(status + "\t" + label.replace("\n", " ") + "\n")


def check(label, ok, hint=None):
    """Print PASS or FAIL for label. hint is printed under a FAIL only."""
    global _fails
    if ok:
        print("  \033[32mPASS\033[0m " + label)
        _record("PASS", label)
    else:
        _fails += 1
        print("  \033[31mFAIL\033[0m " + label)
        _record("FAIL", label)
        if hint:
            for line in str(hint).splitlines():
                print("         " + line)
    return ok


def finish():
    sys.exit(min(_fails, 100))
