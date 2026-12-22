# Ticket 21: Secure CI/CD on a real app (Bible Adventures)

**From:** Priya  
**Priority:** High

> ShopFast taught you the pieces. Now apply them to a real repository you already have: **bible-adventures**. It is a small Node static app (Express + vanilla JS) that currently ships with a Jekyll GitHub Pages workflow that does not match the project. Replace that with a proper, least-privilege CI pipeline.

## This really happens

Teams copy a “deploy to Pages” workflow and never revisit it. Actions stay on floating tags, permissions are broader than needed, there is no lockfile, and nothing scans the code or the dependencies before deploy. A real DevSecOps engineer notices the mismatch and puts a pipeline in place that matches the actual stack.

## The target

Repository: [eriakort/bible-adventures](https://github.com/eriakort/bible-adventures) (or your own copy).

What is there today:

- Static site (`index.html`, `js/`, `stories/`) served by a tiny Express server (`server.js`).
- `package.json` with `express` and useful scripts: `npm run lint`, `npm start`.
- **No `package-lock.json`.**
- One workflow: `.github/workflows/jekyll-gh-pages.yml` — a Jekyll Pages deploy. The project is not a Jekyll site. Actions are on floating tags (`@v4`, `@v5`). Permissions are `contents: read` + `pages: write` + `id-token: write` at the workflow level.

## Objectives

Work in **your copy** of bible-adventures (Use this template, or fork, or a branch). Do not need to change the lab repo for the pipeline itself.

1. **Generate a lockfile.** Run `npm install` and commit `package-lock.json`.

   <details><summary>Why this step</summary>

   Without a lockfile, `npm install` can pick different versions tomorrow than it did today. CI would not be reproducible, and a newly published (or compromised) version could land without anyone reviewing it. The lockfile is the record of exactly what you tested. This is the same idea as ticket 13.
   </details>

2. **Replace the Jekyll workflow** with a workflow that matches this app. A good shape:
   - Triggers: `push` to `main` and `pull_request`.
   - `permissions: contents: read` (add `pages: write` and `id-token: write` only on a deploy job, if you still want Pages).
   - Checkout and setup-node **pinned to a full commit SHA** (ticket 06).
   - `npm ci` (fails if the lockfile is missing or out of date).
   - `npm run lint`.
   - A dependency or filesystem scan (Trivy or `npm audit --audit-level=high`).
   - Optional: secret scan (gitleaks) on the commits being added.

   <details><summary>Why this step</summary>

   The existing workflow builds a Jekyll site. This project is not Jekyll, so that workflow does not test or protect the code you actually ship. A pipeline should match the stack: install from the lockfile (`npm ci`), run the project's own checks (`npm run lint`), and scan dependencies before anything is deployed. Least-privilege permissions mean a compromised lint job cannot publish the site. Pinning actions to a full SHA stops a moved tag from silently changing what CI runs.
   </details>

3. **(Bonus)** Add a `Dockerfile` for `server.js` (non-root, pinned base) and a `trivy image` step, or keep deploying the static site to GitHub Pages with a dedicated deploy job that has the extra permissions.

   <details><summary>Why this step</summary>

   If you ship a container, the image is part of the attack surface — same lesson as ticket 04. If you stay on Pages, the deploy job is the only place that needs write permissions; keeping them off the scan job limits blast radius.
   </details>

4. Push the workflow and confirm a green run in the Actions tab.

   <details><summary>Why this step</summary>

   A workflow file that has never run is only a guess. The green run is the evidence that install, lint, and scan actually pass on the code you committed.
   </details>

5. In **this lab**, write `reports/21-cicd.md` covering:
   - What was wrong with the old workflow.
   - What the new pipeline runs, and why each step is there.
   - The commit SHA(s) you pinned, and where you took them from.
   - A link to a successful Actions run (or a screenshot path).

   <details><summary>Why this step</summary>

   Writing it down is how the work becomes something you can explain in an interview. The report is the portfolio piece; the green run is the proof.
   </details>

## Check

```bash
./scripts/check.sh 21
```

The check only looks at `reports/21-cicd.md` in **this lab**. The pipeline itself lives in your bible-adventures copy, so a missing report is the only thing that fails here.

<details><summary>Hint: pinning actions</summary>

Floating tags (`@v4`) can move. A full 40-character SHA cannot. On the action’s release page, copy the commit SHA of the tag you want, and write `uses: actions/checkout@<sha> # v4.x.x`.
</details>

<details><summary>Hint: lockfile</summary>

`npm ci` is the CI command. It installs exactly what `package-lock.json` says and fails if the lockfile is absent or does not match `package.json`. `npm install` is for generating or updating the lockfile locally.
</details>

<details><summary>Hint: least privilege</summary>

A lint-and-scan job needs `contents: read` only. Pages deploy needs `pages: write` and `id-token: write`, but only on the deploy job — not on the whole workflow.
</details>
