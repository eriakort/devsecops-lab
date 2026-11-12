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

Create `k8s/networkpolicy.yaml` with NetworkPolicies so that, in the `shopfast` namespace:

1. All incoming traffic is **denied by default**
2. ShopFast accepts traffic on its port (it's the public app)
3. Payments accepts traffic **only from pods labelled `app: checkout`**

Apply it (`kubectl apply -f k8s/networkpolicy.yaml`) and re-run the command above: it should now time out.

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
