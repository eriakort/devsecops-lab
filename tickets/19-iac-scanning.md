# Ticket 19: Scan the infrastructure code

**From:** Priya  
**Priority:** High

> The application and the cluster are looking better, but we also manage cloud resources with Terraform. The current modules were written in a hurry and almost certainly have the usual misconfigurations. Scan them, fix the high-severity findings, and make sure the pipeline would catch a regression.

## This really happens

Infrastructure-as-code (IaC) misconfigurations are one of the most common ways organisations get breached: public storage buckets, open security groups, overly permissive IAM, missing encryption, etc. Scanning Terraform (or CloudFormation, Helm, Kubernetes YAML) before it is applied is standard DevSecOps practice.

## Objectives

1. Look at the intentionally insecure Terraform in `iac/`. It represents a small piece of ShopFast's cloud footprint.

   <details><summary>Why this step</summary>

   You need to see the mistakes in the file before the scanner names them.
   </details>
2. Scan it with Trivy:
   ```bash
   trivy config --severity HIGH,CRITICAL iac/
   ```

   <details><summary>Why this step</summary>

   IaC scanning is the same idea as image scanning, applied to resources you are about to create. No cloud account needed.
   </details>
3. Fix the high- and critical-severity findings (make buckets private, restrict security groups, enable encryption, drop unnecessary privileges, etc.). Re-scan until Trivy reports no HIGH/CRITICAL issues.

   <details><summary>Why this step</summary>

   The scan is the test. Green means the resources you would apply are no longer the ones that get breached.
   </details>
4. (Bonus) Add a `trivy config` step to the CI workflow from ticket 06 so new IaC problems are blocked automatically.

   <details><summary>Why this step</summary>

   A local scan is easy to skip. A CI step means the next public bucket fails the pull request.
   </details>
5. Write a short note in `reports/19-iac.md` listing the original findings and what you changed.

   <details><summary>Why this step</summary>

   The note is how you remember which check mattered and what the fix actually was.
   </details>

## Check

```bash
./scripts/check.sh 19
```

<details><summary>Hint: what Trivy looks for</summary>

Trivy config scanning uses built-in checks (and can use OPA/Rego). Typical findings include:
- `aws_s3_bucket` with public ACLs or policies
- security groups open to `0.0.0.0/0` on sensitive ports
- missing `server_side_encryption_configuration`
- IAM policies with `*` actions or resources

Fix the resource definitions; you do not need a real AWS account or to run `terraform apply`.
</details>

<details><summary>Hint: keeping the lab self-contained</summary>

The check only runs `trivy config` against the `iac/` directory. It does not require Terraform to be installed or any cloud credentials.
</details>
