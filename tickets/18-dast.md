# Ticket 18: Attack the running app (DAST)

**From:** Priya  
**Priority:** High

> Semgrep found some of the injection bugs, but a scanner that only looks at source cannot see everything that happens at runtime. Run a dynamic scan against the live ShopFast service and prove the remaining issues are gone.

## Objectives

1. Start the lab (`./scripts/lab-up.sh`) so ShopFast is reachable inside the cluster.
2. Run a DAST tool against it. OWASP ZAP in baseline mode is a good starting point (you can run it as a Job or from the codespace if you port-forward):
   ```bash
   # Example: port-forward then zap-baseline
   kubectl -n shopfast port-forward svc/shopfast 8080:80 &
   # then run zap or nuclei against http://127.0.0.1:8080
   ```
3. Confirm the scanner finds at least one of the known issues (SQL injection on `/products`, command injection on `/ping`, or the debug endpoint) on the *vulnerable* version.
4. After fixing the code (ticket 05), re-scan and show the findings are gone. Save the before/after reports under `reports/18-dast/`.

## Check

```bash
./scripts/check.sh 18
```

<details><summary>Hint: tools</summary>

- OWASP ZAP baseline: `docker run -t owasp/zap2docker-stable zap-baseline.py -t http://host.docker.internal:8080`
- Nuclei: many community templates for SQLi and command injection.
- The check looks for a report directory and a short note that the critical findings were cleared.
</details>
