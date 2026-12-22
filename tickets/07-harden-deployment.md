# Ticket 07: The pod can take over the node

**From:** Platform team
**Priority:** 🔴 Critical

> Our cluster review shows the ShopFast pod is `privileged` and mounts the node's whole filesystem. Combined with the command injection from ticket 05, an attacker could have escaped to the node. Lock the workload down.

## See the danger first

With the **original** manifest deployed:
```bash
kubectl -n shopfast exec deploy/shopfast -- ls /host/etc/kubernetes
kubectl -n shopfast exec deploy/shopfast -- id
```
The first command lists the node's Kubernetes configuration from **inside the pod**. That is what "container escape" looks like.

## Objectives

1. Remove `privileged` and the `hostPath` volume.

   <details><summary>Why this step</summary>

   A privileged container, or one that mounts the host filesystem, can take over the node. Those two settings are the shortest path from "app bug" to "cluster compromise."
   </details>

2. Set a container `securityContext` with: `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities: drop: ["ALL"]`, `seccompProfile: RuntimeDefault`.

   <details><summary>Why this step</summary>

   Each field closes one escalation path: no root, no gaining privileges, no writing malware to disk, no extra kernel capabilities, a default syscall filter. Together they are the restricted baseline.
   </details>

3. Add CPU and memory **requests and limits**.

   <details><summary>Why this step</summary>

   Without limits, one pod can starve the node (or hide a miner). Limits are also what many policy engines require before they will admit the pod.
   </details>

4. Move `DB_PASSWORD` (and `API_TOKEN` from ticket 01) out of the manifest into a Kubernetes **Secret**, and load it with `envFrom` / `secretKeyRef`.

   <details><summary>Why this step</summary>

   A password in a Deployment YAML ends up in Git and in etcd in clear intent, even if base64'd. A Secret is still not encryption, but it is the minimum separation (ticket 20 goes further).
   </details>

5. Use a fixed image tag (`shopfast:1.0`, which `lab-up.sh` builds for you) instead of `:latest`.

   <details><summary>Why this step</summary>

   `:latest` is not a version. You cannot roll back to it, and you cannot be sure two nodes run the same bits. A fixed tag is the start of knowing what you deployed.
   </details>

6. Bonus: label the namespace so Kubernetes' built-in **Pod Security Admission** enforces the `restricted` profile.

   <details><summary>Why this step</summary>

   A hardened Deployment can be replaced by an unhardened one. Admission enforcement means the cluster rejects the unhardened one.
   </details>

## Check

```bash
./scripts/check.sh 07
```

<details><summary>Hint: readOnlyRootFilesystem breaks things?</summary>

Many apps need to write temporary files. Mount an `emptyDir` volume at `/tmp`. The rest of the filesystem stays read-only.
</details>

<details><summary>Hint: the Secret</summary>

```bash
kubectl -n shopfast create secret generic shopfast-app \
  --from-literal=DB_PASSWORD='something-new' --from-literal=API_TOKEN='something-new'
```
Then in the container: `envFrom: [{secretRef: {name: shopfast-app}}]`.
Note that Kubernetes Secrets are only *base64-encoded*, not encrypted. Anyone allowed to read them sees them in clear text. Ticket 08 deals with who may read them.
</details>

<details><summary>Hint: Pod Security Admission</summary>

Add to the Namespace's metadata:
```yaml
labels:
  pod-security.kubernetes.io/enforce: restricted
```
Careful: the `payments` deployment in the same namespace must then comply too. The plain `nginx` image runs as root, so look at `nginxinc/nginx-unprivileged`, which listens on port 8080.
</details>
