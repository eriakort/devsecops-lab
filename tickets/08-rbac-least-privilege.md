# Ticket 08: Stolen service account token

**From:** Red team exercise report
**Priority:** 🔴 Critical

> During our exercise we got code execution in the ShopFast pod (through `/ping`), read the pod's service account token, and used it to read **every Secret in the cluster**.

## Reproduce the attack

```bash
./incidents/08-stolen-token.sh
```

## Objectives

1. Find out what the `shopfast` service account is allowed to do:
   ```bash
   kubectl auth can-i --list --as=system:serviceaccount:shopfast:shopfast
   kubectl get clusterrolebindings -o wide | grep shopfast
   ```

   <details><summary>Why this step</summary>

   cluster-admin on an app ServiceAccount means anyone who steals the pod token owns the cluster. This app does not need the API.
   </details>
2. Answer for yourself: does ShopFast **call the Kubernetes API at all**? (Read `app.py`.)

   <details><summary>Why this step</summary>

   kubectl auth can-i is the proof, not the YAML. You are checking the effective permission an attacker would have.
   </details>
3. Apply least privilege:
   - delete the `cluster-admin` binding (from the cluster **and** from `k8s/shopfast.yaml`)
   - stop mounting the token into the pod (`automountServiceAccountToken: false`)

   <details><summary>Why this step</summary>

   If the app does not call the API, it should not have a token in the filesystem waiting to be read.
   </details>
4. Re-run `./incidents/08-stolen-token.sh` and confirm the attack is now blocked.

   <details><summary>Why this step</summary>

   Re-running the attack is the proof the permission is gone. A YAML change you have not tested is a guess.
   </details>
5. In `reports/08-rbac.md`: if an app *did* need to, say, read ConfigMaps in its own namespace, what would the minimal Role and RoleBinding look like? Write it out.


   <details><summary>Why this step</summary>

   Least privilege is not 'no access'. It is the smallest Role that still lets the app work. Writing that Role is the skill.
   </details>
## Check

```bash
./scripts/check.sh 08
```

<details><summary>Hint: deleting the binding</summary>

`kubectl apply` never deletes things you removed from a file. Delete it explicitly:
`kubectl delete clusterrolebinding shopfast-admin`
</details>

<details><summary>Hint: Role vs ClusterRole</summary>

A **Role** + **RoleBinding** grants permissions in one namespace. A **ClusterRole** + **ClusterRoleBinding** grants them everywhere. Prefer the narrowest scope, specific `resources`, and specific `verbs` (`get`, `list`, not `*`).
</details>
