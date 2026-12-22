# Ticket 09: Everything can talk to everything

**From:** Payments team
**Priority:** High

> The payments service must only accept traffic from checkout. Right now any pod in the cluster, including a compromised ShopFast, can call it directly.

## See the problem

```bash
kubectl -n shopfast exec deploy/shopfast -- python3 -c \
  "import urllib.request; print(urllib.request.urlopen('http://payments.shopfast.svc', timeout=3).status)"
```
`200` means ShopFast can reach payments.

## Objectives

1. Add a default-deny NetworkPolicy in the `shopfast` namespace.

   <details><summary>Why this step</summary>

   With no policy, every pod can talk to every other pod. Default deny flips the question from "what do we block?" to "what do we explicitly allow?"
   </details>

2. Allow the paths that must work: anyone to the public app, and only the checkout-labelled pods to payments.

   <details><summary>Why this step</summary>

   Deny-all with no allows takes the site down. The skill is allowing exactly the traffic the app needs and nothing else.
   </details>

3. Prove both directions: a random pod cannot reach payments; a checkout pod can; the public app is still reachable.

   <details><summary>Why this step</summary>

   A policy you have not probed is a guess. The check (and your own probes) are how you know the segmentation is real.
   </details>

## Check

```bash
./scripts/check.sh 09
```

<details><summary>Hint: default deny</summary>

```yaml
spec:
  podSelector: {}          # all pods in the namespace
  policyTypes: ["Ingress"] # and no ingress rules = nothing allowed in
```
</details>

<details><summary>Hint: ports</summary>

A NetworkPolicy matches the **pod's** port (the `targetPort`), not the Service port. ShopFast listens on 5000. Payments listens on 80, or on 8080 if you switched to the unprivileged nginx in ticket 07.
</details>

<details><summary>Going further</summary>

Add **egress** rules too. What does ShopFast need to reach? (DNS on port 53 at minimum.) Egress rules limit what an attacker can connect *out* to, such as their own server.
</details>
