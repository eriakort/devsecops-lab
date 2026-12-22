# Ticket 17: Detect it while it is running

**From:** Priya  
**Priority:** High

> The cryptominer in ticket 11 was found by hand. Next time we want the cluster to tell us. Deploy Falco and write (or enable) a rule that would have caught that miner.

## Objectives

1. Deploy Falco (Helm is the easiest path on kind):
   ```bash
   helm repo add falcosecurity https://falcosecurity.github.io/charts
   helm repo update
   helm install falco falcosecurity/falco --namespace falco --create-namespace \
     --set driver.kind=modern_ebpf
   ```

   <details><summary>Why this step</summary>

   Build-time scans cannot see what a process does after it starts. Falco watches syscalls on the node.
   </details>
2. Confirm Falco is running and producing events (`kubectl -n falco logs -l app.kubernetes.io/name=falco`).

   <details><summary>Why this step</summary>

   An agent that has never alerted is untested. You need to see a real event become a real alert.
   </details>
3. Trigger a suspicious action (the cryptominer simulation from ticket 11, or a simple privileged pod / reverse shell style command) and show the corresponding Falco alert in the logs or in a report.

   <details><summary>Why this step</summary>

   Detection without a response is a log. The note is you deciding what you would do with the alert.
   </details>
4. (Optional) Write a short custom rule or enable an existing one that matches the lab's miner pattern. Document what you chose and why in `reports/17-falco.md`.


   <details><summary>Why this step</summary>

   A custom rule is how you turn a lab-specific pattern into a detection you would keep. Documenting it is what makes it reusable.
   </details>
## Check

```bash
./scripts/check.sh 17
```

<details><summary>Hint: kind and eBPF</summary>

kind clusters support the modern eBPF driver. If the DaemonSet stays in CrashLoop, check the Falco chart values for `driver.kind` and node selectors. The official Falco Helm chart docs are the source of truth.
</details>
