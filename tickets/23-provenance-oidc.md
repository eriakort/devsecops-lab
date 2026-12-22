# Ticket 23: Prove where it came from (provenance and short-lived credentials)

**From:** Priya  
**Priority:** High

> Ticket 16 signed the image. A signature says “someone with this key signed it.” It does not say “this image was built from commit abc by the CI job, not from a laptop.” Ticket 02 said prefer short-lived credentials over a static cloud key. This ticket finishes both.

## This really happens

A stolen CI token or a long-lived cloud key is how supply-chain attacks land. Provenance (an attestation) ties the artifact to the build. OIDC lets CI assume a cloud role for a few minutes and then the credential dies. No key to leak in git history.

## Objectives

1. **Attest the image.** After you have signed it (ticket 16), attach a provenance attestation:

   ```bash
   # Predicate can be a small JSON you write: builder, repo, commit, how it was built.
   echo '{"builder":"lab","repo":"devsecops-lab","commit":"'"$(git rev-parse --short HEAD)"'"}' > /tmp/predicate.json
   cosign attest --key .lab/cosign.key --predicate /tmp/predicate.json --type custom shopfast:1.0
   cosign verify-attestation --key cosign.pub --type custom shopfast:1.0
   ```

   <details><summary>Why this step</summary>

   Signing answers “was this approved?” Attestation answers “where did it come from?” Together they are what an admission policy or a customer can check. The lab uses a custom predicate so you see the shape; production often uses SLSA or SPDX.
   </details>

2. Save the verify output (or a note that it succeeded) in `reports/23-provenance.md`, plus the predicate you used.

   <details><summary>Why this step</summary>

   The attestation is useless if you cannot show it verified. The report is the evidence, same as the other tickets.
   </details>

3. **Replace the long-lived cloud key story with OIDC.** In the same report, write the flow you would use instead of the static key from ticket 02:

   - GitHub Actions requests an OIDC token for this repo and this workflow.
   - The cloud provider trusts that token only for a specific role (for example, push to one registry).
   - The role’s credentials last minutes, not months.
   - Nothing secret is stored in the repo or in Actions secrets for that path.

   You do not need a real cloud account. A clear sequence diagram in words is enough.

   <details><summary>Why this step</summary>

   Ticket 02’s containment was “rotate the key.” The lasting fix is “do not have a long-lived key.” OIDC is how CI gets cloud access without a secret that can end up in git history or in a stolen token’s environment.
   </details>

4. Name one thing that must still be true for OIDC to be safe (repo allow-list, workflow path, branch, or permissions on the role).

   <details><summary>Why this step</summary>

   OIDC is not magic. If any workflow in any branch can assume the production role, you have recreated the stolen-key problem with extra steps. The constraint is the control.
   </details>

## Check

```bash
./scripts/check.sh 23
```

The check looks at your report. If `cosign` and a signed image are available it also tries to note that; the report is what must pass.

<details><summary>Hint: predicate</summary>

Any small JSON is fine. Include at least the commit and the fact that CI (or you, in the lab) built it. `cosign attest` stores it; `verify-attestation` checks the signature over that statement.
</details>

<details><summary>Hint: OIDC in one paragraph</summary>

“The workflow’s `permissions` include `id-token: write`. The job requests a token whose subject is `repo:ORG/NAME:ref:refs/heads/main`. The cloud role’s trust policy allows only that subject. The job calls the cloud CLI, which exchanges the token for short-lived credentials. There is no `AWS_SECRET_ACCESS_KEY` in secrets.”
</details>
