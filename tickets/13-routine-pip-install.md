# Ticket 13: A routine pip install

**From:** Marco
**Priority:** 🔴 Critical

> Last Tuesday I needed request IDs in our logs. I asked an AI assistant, and it said "ShopFast already has a package for that: `pip install shopfast-reqid`". It installed fine and it works. But security just flagged our dev environment for something called a `.pth` file, and I never imported anything strange. Can you look? I've also been running the tests all week with my `.env` loaded.

## This really happens

On 24 March 2026, attackers used a PyPI token stolen from a compromised CI pipeline to publish litellm 1.82.7 and 1.82.8. Version 1.82.8 added `litellm_init.pth` to `site-packages`. Python runs import lines in `.pth` files every time an interpreter starts, so the credential stealer ran on every `python`, `pip` or `pytest` call, even if nothing imported litellm. The file was listed in the wheel's RECORD, so `pip install --require-hashes` would still have accepted it if that version had been locked. PyPI quarantined the package about three hours after the first malicious upload.

Marco's package is a second pattern: AI coding assistants sometimes suggest packages that do not exist. Attackers register those names ("slopsquatting"). A 2024 study of 16 code-generating models found that about 20% of the packages they suggested did not exist.

- Snyk's analysis of the litellm compromise: https://snyk.io/articles/poisoned-security-scanner-backdooring-litellm
- LWN, "The many failures leading to the LiteLLM compromise": https://lwn.net/Articles/1064693/
- Spracklen et al., "We Have a Package for You! A Comprehensive Analysis of Package Hallucinations by Code Generating LLMs": https://arxiv.org/abs/2406.10279
- Python docs on `.pth` files: https://docs.python.org/3/library/site.html

## Reproduce what happened

```bash
./incidents/13-pth-implant.sh
```
This builds a **fake** `shopfast-reqid` locally and installs it into the lab's Python environment (`.lab/venv`) with the real pip, offline. Its hook writes only the **names** of secret-looking environment variables to `.lab/exfil.log`. It never reads their values or connects to the network. A real implant would do both.

> ⚠️ `shopfast-reqid` is a name invented for this lab. Never install it from PyPI. If it ever shows up there, it is not ours.

## Objectives

1. Reproduce what happened: a one-off install left a `.pth` file that runs at every Python start.

   <details><summary>Why this step</summary>

   You need to see the mechanism. A `.pth` file is not a library you import; it executes when the interpreter starts. That is why it saw every environment variable.
   </details>

2. Move to a hash-locked lockfile and install with `require-hashes`.

   <details><summary>Why this step</summary>

   Hashes stop a download that is not the file you locked. They would not have stopped a malicious release you deliberately locked — that is what the next step is for.
   </details>

3. Add a cooldown so brand-new uploads are not installed immediately.

   <details><summary>Why this step</summary>

   Most malicious releases are yanked within hours. A cooldown means you never install the version that only existed for that window.
   </details>

4. Treat every variable the implant saw as stolen: revoke and rotate, then review use since the install.

   <details><summary>Why this step</summary>

   The implant ran in the environment that held real keys. Same containment rule as tickets 02 and 12.
   </details>

## Check

```bash
./scripts/check.sh 13
```

<details><summary>Hint 1: what a .pth file can do</summary>

At start-up, Python's `site` module reads every `*.pth` file in `site-packages`. Most lines are just folders to add to `sys.path`. But a line that starts with `import` is **executed**. That is a startup hook, with no `import shopfast_reqid` needed anywhere.
```bash
grep -l '^import' .lab/venv/lib/python3*/site-packages/*.pth
```
</details>

<details><summary>Hint 2: making the lock file</summary>

`uv` is installed in the codespace. Keep your direct dependencies in `app/requirements.in` and let uv work out the rest:
```bash
cd app
uv pip compile requirements.in --universal --generate-hashes --python-version 3.12 -o requirements.txt
```
`--universal` keeps the hashes for every platform (your codespace, the Docker image, a colleague's Mac). When pip sees hashes, it refuses any file whose hash doesn't match.
</details>

<details><summary>Hint 3: pip.conf</summary>

```ini
[install]
require-hashes = true
uploaded-prior-to = P7D
```
`require-hashes` turns on hash checking for every install. A package with no hash, such as `pip install shopfast-reqid`, is refused. `uploaded-prior-to` (pip 26.1 or newer) makes pip ignore files uploaded in the last 7 days. Use a duration such as `P7D` rather than a date: a fixed date goes stale. You can use the same settings in your own shell with `export PIP_CONFIG_FILE="$PWD/app/pip.conf"`.
</details>

<details><summary>Hint 4: the report</summary>

Treat every secret in the log as **stolen**. A real implant would have sent their values. Revoke and rotate each one, then check where they were used afterwards. For litellm, be honest: hashes would **not** have stopped a malicious version that you deliberately locked. They stop a package or file you did not lock. A cooldown would have helped, because the malicious versions were removed within hours. Reviewing what changed in a dependency before you lock a new version helps too.
</details>

**Going further:** `uv` has its own cooldown setting (`exclude-newer`), and Dependabot can wait before proposing updates (`cooldown:` in `.github/dependabot.yml`). Which tools in your team install Python packages, and does each one honour the cooldown?
