# Ticket 20: Secrets from outside the cluster

**From:** Priya  
**Priority:** High

> The hardened Deployment still has a Kubernetes Secret that lives in Git (or is created by hand). In production we never want long-lived secrets in manifests or in the cluster's etcd if we can avoid it. Move the ShopFast credentials to an ExternalSecret so they come from an external store.

## This really happens

Kubernetes Secrets are only base64-encoded, not encrypted by default, and they end up in etcd, in backup systems, and often in Git. External Secrets Operator (or Vault, AWS Secrets Manager, GCP Secret Manager, etc.) lets the cluster pull secrets at runtime from a proper secret manager.

## Objectives

1. Install External Secrets Operator:
   ```bash
   helm repo add external-secrets https://charts.external-secrets.io
   helm install external-secrets external-secrets/external-secrets \
     --namespace external-secrets --create-namespace
   ```
2. Create a SecretStore (or ClusterSecretStore) that can provide the ShopFast credentials. For the lab you may use the Kubernetes provider pointing at an existing Secret, or a simple fake/local store. The goal is that the credentials are **not** written in plain text in the Deployment or in a committed Secret manifest.
3. Create an ExternalSecret in the `shopfast` namespace that syncs `DB_PASSWORD` and `API_TOKEN` into a Kubernetes Secret named `shopfast-app`.
4. Update the ShopFast Deployment (from ticket 07) to consume that Secret via `envFrom` or individual `secretKeyRef`s. The Deployment YAML itself must not contain the secret values.
5. Confirm the ExternalSecret is `Ready` / `SecretSynced` and the application still starts.
6. Write a short note in `reports/20-external-secrets.md` explaining where the secret would live in a real environment and why this is better than a committed Secret.

## Check

```bash
./scripts/check.sh 20
```

<details><summary>Hint: External Secrets Operator Kubernetes provider</summary>

The Kubernetes provider lets an ExternalSecret read from another Secret in the cluster (useful for the lab). In production you would point the SecretStore at Vault, AWS Secrets Manager, GCP Secret Manager, etc.

Minimal example structure:
```yaml
apiVersion: external-secrets.io/v1beta1
kind: SecretStore
metadata:
  name: shopfast-store
  namespace: shopfast
spec:
  provider:
    kubernetes:
      remoteNamespace: shopfast
      server:
        caProvider:
          type: ConfigMap
          name: kube-root-ca.crt
          key: ca.crt
---
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: shopfast-app
  namespace: shopfast
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: shopfast-store
    kind: SecretStore
  target:
    name: shopfast-app
  data:
    - secretKey: DB_PASSWORD
      remoteRef:
        key: source-secret
        property: DB_PASSWORD
```
</details>

<details><summary>Hint: keep the lab working</summary>

The check looks for an ExternalSecret named something like `shopfast-app` that is synced, and that the Deployment does not contain plain-text password values. You do not need a real external secret manager for the lab.
</details>
