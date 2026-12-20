"""Works out what this week's advisories (lab/advisories/2026-12-week50.json) mean for
ShopFast right now. Used by scripts/check.sh 14 and the self-test's model answer."""
import json
import re
import subprocess

DIGEST = "lab/advisories/2026-12-week50.json"
K8S_IDS = ("CVE-2026-124275", "CVE-2026-126533")
LAB_ID = "LAB-2026-0001"
K8S_FIXED_PATCH = {35: 12, 36: 8, 37: 4}  # minor -> first fixed patch release


def advisories():
    with open(DIGEST, encoding="utf-8") as f:
        return json.load(f)["advisories"]


def cluster_version():
    """(major, minor, patch, text) of the running kube-apiserver, or None if unreachable."""
    try:
        r = subprocess.run(["kubectl", "version", "-o", "json", "--request-timeout=5s"],
                           capture_output=True, text=True, timeout=20)
        text = json.loads(r.stdout)["serverVersion"]["gitVersion"]
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired):
        return None
    m = re.match(r"v?(\d+)\.(\d+)\.(\d+)", text)
    return (int(m[1]), int(m[2]), int(m[3]), text) if m else None


def k8s_affected(ver):
    major, minor, patch = ver[:3]
    if major != 1:
        return major < 1
    if minor < min(K8S_FIXED_PATCH):
        return True
    if minor > max(K8S_FIXED_PATCH):
        return False
    return patch < K8S_FIXED_PATCH[minor]


def locked_version(package, path="app/requirements.txt"):
    """The ==version of package in a requirements file, or None."""
    try:
        text = open(path, encoding="utf-8").read()
    except OSError:
        return None
    m = re.search(r"^\s*" + re.escape(package) + r"\s*==\s*([^\s;\\]+)", text, re.I | re.M)
    return m[1] if m else None


def version_tuple(v):
    return tuple(int(x) for x in re.findall(r"\d+", v)[:3])


def lab_affected(itsdangerous_version):
    return itsdangerous_version is not None and version_tuple(itsdangerous_version) < (2, 2, 0)
