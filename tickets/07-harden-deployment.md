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

Edit `k8s/shopfast.yaml` (the `shopfast` Deployment):

1. Remove `privileged` and the `hostPath` volume
2. Set a container `securityContext` with: `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities: drop: ["ALL"]`, `seccompProfile: RuntimeDefault`
3. Add CPU and memory **requests and limits**
4. Move `DB_PASSWORD` (and `API_TOKEN` from ticket 01) out of the manifest into a Kubernetes **Secret**, and load it with `envFrom` / `secretKeyRef`
5. Use a fixed image tag (`shopfast:1.0`, which `lab-up.sh` builds for you) instead of `:latest`
6. Bonus: label the namespace so Kubernetes' built-in **Pod Security Admission** enforces the `restricted` profile

Deploy with `./scripts/lab-up.sh`. If the pod doesn't start, `kubectl -n shopfast describe pod -l app=shopfast` and `kubectl -n shopfast get events` will tell you why.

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
