# Ticket 10: Make the rules enforce themselves

**From:** Priya
**Priority:** Normal

> You've fixed ShopFast, but tomorrow another team will deploy a privileged `:latest` container with no limits. Make the cluster itself refuse insecure workloads.

## Objectives

1. Install **Kyverno**, a policy engine that checks every resource sent to the Kubernetes API (an "admission controller"):
   ```bash
   kubectl create -f https://github.com/kyverno/kyverno/releases/download/v1.19.2/install.yaml
   kubectl -n kyverno rollout status deploy/kyverno-admission-controller
   ```
   (Check Kyverno's docs for the current version and install method. They change.)

   <details><summary>Why this step</summary>

   Policy as code only helps if the controller is actually admitting requests.
   </details>
2. Write policies in `policies/` that **block** (Enforce mode, not just Audit) pods that:
   - are privileged
   - use the `:latest` tag or no tag at all
   - have no CPU/memory limits

   <details><summary>Why this step</summary>

   These are the mistakes from ticket 07. Encoding them as policy means the next apply cannot reintroduce them.
   </details>
3. Apply them: `kubectl apply -f policies/`

   <details><summary>Why this step</summary>

   A policy that rejects the real app will be disabled. You need bad rejected and good accepted.
   </details>
4. Try to break your own rules:
   ```bash
   kubectl run test --image=nginx:latest
   ```
   You should get a clear rejection message.

   <details><summary>Why this step</summary>

   Trying to break your own rules is how you learn what the policy actually matches. A policy you have not violated on purpose is untested.
   </details>
5. Make sure the hardened ShopFast still deploys.


   <details><summary>Why this step</summary>

   A policy that blocks the real app will be turned off. The hardened deployment must still be admitted.
   </details>
## Check

```bash
./scripts/check.sh 10
```

<details><summary>Hint: where to start</summary>

Kyverno publishes a large library of ready-made sample policies on its website (search for "Kyverno policies disallow privileged"). Reading and adapting them is exactly what you'd do at work. Set `failureAction: Enforce`.
</details>

<details><summary>Hint: don't lock yourself out</summary>

Exclude system namespaces (`kube-system`, `kyverno`, `local-path-storage`) so that cluster components keep working.
</details>

**Discussion for `reports/10-policy.md`:** Pod Security Admission (ticket 07) vs Kyverno. What can each do? When would you use both?
