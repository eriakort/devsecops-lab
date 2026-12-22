# Ticket 00: Welcome aboard (orientation)

**From:** Priya (Engineering Manager)
**Priority:** Normal

> Welcome to ShopFast! Before you change anything, get to know what we run. Please explore the app and the cluster and write me a short summary of what you find. Nothing fancy.

## Objectives

1. Start the lab: `./scripts/lab-up.sh`

   <details><summary>Why this step</summary>

   Nothing else in the lab exists until the cluster and the app are running. You are standing up the system you will spend the rest of the tickets hardening.
   </details>

2. Explore the cluster:
   ```bash
   kubectl get nodes                 # the machines in the cluster
   kubectl get namespaces            # logical "folders" for workloads
   kubectl get all -n shopfast       # what runs in the shopfast namespace
   kubectl describe pod -n shopfast -l app=shopfast
   ```

   <details><summary>Why this step</summary>

   You cannot secure what you have not seen. Nodes, namespaces, and pods are the map. Later tickets (RBAC, network policy, incidents) all assume you can find a workload and describe it.
   </details>

3. Talk to the app. In one terminal:
   ```bash
   kubectl -n shopfast port-forward svc/shopfast 8080:80
   ```
   In a second terminal (click **+** in the terminal panel):
   ```bash
   curl localhost:8080/health
   curl "localhost:8080/products?q=mug"
   ```

   <details><summary>Why this step</summary>

   A running app is the thing users (and attackers) hit. Confirming `/health` and a real request works means you know the baseline before you start breaking and fixing things.
   </details>

4. Read the files `app/app.py`, `app/Dockerfile` and `k8s/shopfast.yaml`. You don't need to understand everything yet.

   <details><summary>Why this step</summary>

   These three files are the whole delivery path: code, image, deployment. Almost every later ticket changes one of them. A first read is how you notice what already looks wrong.
   </details>

5. Write `reports/00-orientation.md` covering: what the app does, what runs in the cluster, and **anything that looks risky to you** (a gut feeling is fine).

   <details><summary>Why this step</summary>

   Writing it down forces you to notice. At the end of the lab you will compare this list with what you actually found — that gap is the learning.
   </details>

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
