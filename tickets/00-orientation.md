# Ticket 00: Welcome aboard (orientation)

**From:** Priya (Engineering Manager)
**Priority:** Normal

> Welcome to ShopFast! Before you change anything, get to know what we run. Please explore the app and the cluster and write me a short summary of what you find. Nothing fancy.

## Objectives

1. Start the lab: `./scripts/lab-up.sh`
2. Explore the cluster:
   ```bash
   kubectl get nodes                 # the machines in the cluster
   kubectl get namespaces            # logical "folders" for workloads
   kubectl get all -n shopfast       # what runs in the shopfast namespace
   kubectl describe pod -n shopfast -l app=shopfast
   ```
3. Talk to the app. In one terminal:
   ```bash
   kubectl -n shopfast port-forward svc/shopfast 8080:80
   ```
   In a second terminal (click **+** in the terminal panel):
   ```bash
   curl localhost:8080/health
   curl "localhost:8080/products?q=mug"
   ```
4. Read the files `app/app.py`, `app/Dockerfile` and `k8s/shopfast.yaml`. You don't need to understand everything yet.
5. Write `reports/00-orientation.md` covering: what the app does, what runs in the cluster, and **anything that looks risky to you** (a gut feeling is fine).

## Key ideas

- **Container**: an app packaged with everything it needs, built from a *Dockerfile* into an *image*.
- **Pod**: Kubernetes' smallest unit; it runs one or more containers.
- **Deployment**: keeps the desired number of pods running.
- **Service**: a stable network name for a set of pods.
- **Namespace**: groups resources; also a security boundary for RBAC and policies.

<details><summary>Hint: things that could look risky</summary>

Search `k8s/shopfast.yaml` for the words `privileged`, `hostPath` and `cluster-admin`. Search `app/` for `password` and `token`. Each of these will become a ticket.
</details>

No automated check for this one. Keep your list: at the end of the lab, compare it with everything you found.
