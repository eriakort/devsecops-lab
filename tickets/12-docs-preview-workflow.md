# Ticket 12: The docs-preview workflow

**From:** Priya
**Priority:** 🔴 Critical

> Overnight a brand-new GitHub account opened 31 pull requests against our docs. Most just add a "donate" link, but one title looks odd. Our docs-preview workflow ran on every one of them. It uses the bot token that can publish our packages. Was that a problem? Find out, fix the workflow, and tell me what we must do now.

## This really happens

On 14 July 2026 an attacker opened dozens of pull requests against the AsyncAPI generator repository to hide the one that mattered. A `pull_request_target` workflow checked out and ran the pull request's code with access to the repository's secrets, which gave the attacker a privileged bot token; it was then used to publish five trojanized npm package versions. In May 2026 the TanStack packages were compromised through the same trigger, combined with a poisoned GitHub Actions cache.

- AsyncAPI's own incident report: https://www.asyncapi.com/blog/miasma-supply-chain-attck
- Wiz analysis: https://www.wiz.io/blog/m-red-team-asyncapi-supply-chain-compromise-via-github-actions
- GitHub Security Lab, "Keeping your GitHub Actions and workflows secure: preventing pwn requests": https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/

## Where the workflow is

The workflow is in **`lab/ci/docs-preview.yml`**. In the story it lives in `.github/workflows/`. In the lab it is kept in `lab/ci/`, where GitHub never runs it: this repository is public, and a live copy could really be attacked. Fix it where it is.

## See the danger first

```bash
cat lab/ci/docs-preview.yml
./incidents/12-pwn-request.sh
```
The simulation does what GitHub does: it pastes the pull-request title into the `run:` script **before** the shell reads it. Then it runs only the resulting `echo` commands, with a fake token. Read what the shell receives.

## Objectives

1. Scan the workflow:
   ```bash
   zizmor --offline lab/ci/docs-preview.yml
   zizmor --offline --persona auditor lab/ci/docs-preview.yml   # everything, even low-confidence findings
   ```
   (Give zizmor the file itself. Given the `lab/ci/` folder, it finds nothing to audit, because it expects workflows under `.github/workflows/`.)
   For each finding, write down in one sentence what an attacker could do with it.

   <details><summary>Why this step</summary>

   The bug is in CI, not the app. Understanding the path (event type, checkout, interpolation in a script) is what makes the fix obvious.
   </details>
2. Explain the difference between `pull_request` and `pull_request_target`: which one runs a fork's code, and which one has secrets?

   <details><summary>Why this step</summary>

   pull_request from a fork gets no secrets. Passing the title via env: means the shell never re-reads it as code.
   </details>
3. Fix `lab/ci/docs-preview.yml` so that it still builds the preview, but:
   - pull-request code never runs with secrets or a write token
   - nothing from the pull request (title, body, branch name) is pasted into a `run:` script
   - the token has the least permissions it needs
   - every action is pinned to a full commit SHA, and checkout does not keep the token on disk

   <details><summary>Why this step</summary>

   The old workflow ran PR code with the token in the environment. Assume compromise and rotate first, same as ticket 02.
   </details>
4. Re-run `./incidents/12-pwn-request.sh`: the attacker's title must now be printed as plain text.

   <details><summary>Why this step</summary>

   Re-running the incident script is the regression test. The title must print as text, not execute.
   </details>
5. Write `reports/12-pwn-request.md`: what the workflow exposed, whether you must assume `SHOPFAST_BOT_TOKEN` is stolen (and what you do about it), and how you would find out whether any package was published with it.


   <details><summary>Why this step</summary>

   The report is where you treat the token as stolen and say what you would do. Same containment habit as ticket 02.
   </details>
## Check

```bash
./scripts/check.sh 12
```

<details><summary>Hint 1: pull_request vs pull_request_target</summary>

`pull_request` runs the pull request's code with **no secrets** and a **read-only** token when the pull request comes from a fork: safe for building untrusted code. `pull_request_target` runs in the context of the **base** repository, with its secrets and a write token. It was made for jobs that do not touch the pull request's code, such as labelling. Checking out the pull request's head in it hands that code your secrets.
</details>

<details><summary>Hint 2: getting the title into the script safely</summary>

Pass it through an environment variable, and let the shell expand the variable:
```yaml
- name: Build the preview
  env:
    PR_TITLE: ${{ github.event.pull_request.title }}
  run: echo "Building a docs preview for: ${PR_TITLE}"
```
The shell never re-reads the contents of a variable as code, so quotes and semicolons in the title stay text.
</details>

<details><summary>Hint 3: the comment step</summary>

Commenting on a pull request needs a write token, which a `pull_request` run from a fork does not get. The simplest fix is to drop the comment and keep the preview as a build artifact (`actions/upload-artifact`). If you really need the comment, a separate workflow triggered by `workflow_run` can post it, but that trigger has secrets too: it must never check out or run anything from the pull request, and must treat everything it reads from the first run as untrusted.
</details>

<details><summary>Hint 4: the cache</summary>

A cache written by a job that ran untrusted code must never be restored by a job that has secrets. That is how TanStack's release job ended up executing the attacker's code. Under `pull_request` a cache saved by a fork's run is only visible to that pull request, but the safest preview job has no cache at all.
</details>

<details><summary>Hint 5: the report</summary>

The workflow ran attacker-controlled code with `SHOPFAST_BOT_TOKEN` in its environment, so treat the token as **stolen**: revoke and rotate it first, then investigate. Look at the workflow's run logs for the suspicious pull requests, at the registry for versions published since then (who published them, from where), and at the audit log of the bot account. In AsyncAPI's case the stolen token published packages within hours.
</details>

**Going further:** scan this repository's real workflows too (`zizmor --offline .github/workflows/`). Which findings would you fix, and which would you accept, and why?
