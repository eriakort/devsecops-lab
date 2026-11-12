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
2. Answer for yourself: does ShopFast **call the Kubernetes API at all**? (Read `app.py`.)
3. Apply least privilege:
   - delete the `cluster-admin` binding (from the cluster **and** from `k8s/shopfast.yaml`)
   - stop mounting the token into the pod (`automountServiceAccountToken: false`)
4. Re-run `./incidents/08-stolen-token.sh` and confirm the attack is now blocked.
5. In `reports/08-rbac.md`: if an app *did* need to, say, read ConfigMaps in its own namespace, what would the minimal Role and RoleBinding look like? Write it out.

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
