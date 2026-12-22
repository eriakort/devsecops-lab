# Ticket 16: Sign what you ship

**From:** Priya  
**Priority:** High

> The image is hardened and the pipeline scans it, but the registry is still a trust boundary. Anyone who can push can replace `shopfast:1.0` with something else that looks the same. Sign the image and make the cluster refuse to run anything that isn't signed by us.

## This really happens

Supply-chain attacks on container images are common. Signing (and verifying at admission) is how you move from "we scanned it once" to "we only run what we signed". Cosign + Sigstore is the de-facto standard for this in Kubernetes environments.

## Objectives

1. **Generate a signing key** (lab-only, never commit the private key):
   ```bash
   cosign generate-key-pair
   # creates cosign.key (private) and cosign.pub (public)
   # move the private key somewhere safe, e.g. .lab/cosign.key (already gitignored)
   ```

   <details><summary>Why this step</summary>

   The public key is what the cluster will trust. The private key must never land in the repo.
   </details>
2. **Sign the hardened image**:
   ```bash
   cosign sign --key .lab/cosign.key shopfast:1.0
   ```

   <details><summary>Why this step</summary>

   An unsigned image is indistinguishable from one an attacker pushed. The signature is the claim we built this.
   </details>
3. **Enforce verification** with a Kyverno policy in `policies/` that rejects pods whose images are not signed by your public key. Use Kyverno's `verifyImages` policy (see the Kyverno docs for Cosign).

   <details><summary>Why this step</summary>

   A signature you never check is decoration. Admission-time verification is what stops an unsigned image from running.
   </details>
4. **Prove it works**: try to deploy an unsigned image (e.g. `nginx:1.27-alpine` without signing it). It must be rejected. The existing hardened ShopFast deployment must still be accepted.

   <details><summary>Why this step</summary>

   Same rule as ticket 10: the policy must accept the good case and reject the bad one.
   </details>
5. Commit the **public** key (`cosign.pub`) and the policy. Never commit the private key.


   <details><summary>Why this step</summary>

   Writing down the key handling and the policy is how this becomes something you can explain, not just something that happened to work.
   </details>
## Check

```bash
./scripts/check.sh 16
```

<details><summary>Hint: Kyverno image verification</summary>

Kyverno has a built-in rule type for Cosign. A minimal policy looks like:

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-images
spec:
  validationFailureAction: Enforce
  background: false
  rules:
    - name: verify-cosign
      match:
        any:
          - resources:
              kinds: ["Pod"]
      verifyImages:
        - imageReferences: ["shopfast:*"]
          attestors:
            - count: 1
              entries:
                - keys:
                    publicKeys: |-
                      -----BEGIN PUBLIC KEY-----
                      ...your cosign.pub content...
                      -----END PUBLIC KEY-----
```

Exclude system namespaces if needed. Test with `kubectl apply --dry-run=server`.
</details>

<details><summary>Hint: signing local images</summary>

`cosign sign` works with local images when the registry is not involved (imagePullPolicy: Never). You do not need a remote registry for this lab.
</details>

<details><summary>Hint: private key safety</summary>

Add `.lab/cosign.key` to `.gitignore` if it is not already ignored. The check only looks for the public key and the policy.
</details>
