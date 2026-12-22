# Ticket 11: INCIDENT: "the cluster feels slow"

**Start the simulation first:**
```bash
./incidents/11-cryptominer.sh
```

**From:** Several developers
**Priority:** 🔴 Critical

> Things are sluggish. Nobody changed anything (they say). Find out what's going on.

## Objectives

Work through it like a real incident: **identify → preserve evidence → contain → eradicate → report**.

1. **Identify.** What is running that shouldn't be?
   ```bash
   kubectl get pods -A
   kubectl get deploy -A
   ```
   Look at anything you don't recognise: `describe` it, read its `logs`, look at its environment variables and command.

   <details><summary>Why this step</summary>

   Attackers rarely land in the namespace you are staring at. A cluster-wide look is how a slow cluster becomes a specific pod.
   </details>
2. **Preserve evidence** *before* deleting anything. Save it into `reports/11-evidence/`:
   - the workload's full YAML (`kubectl get ... -o yaml`)
   - its logs
   - anything else useful (events, timestamps)

   <details><summary>Why this step</summary>

   Once you delete the pod, the logs and the spec are gone. Evidence first is what lets you explain root cause.
   </details>
3. **Contain & eradicate.** Remove the malicious workload. Did it leave anything else behind?

   <details><summary>Why this step</summary>

   Containment stops the damage. Do it after you have the evidence, not before.
   </details>
4. **Report.** Write `reports/11-cryptominer.md` with sections: **Summary**, **Timeline**, **Root cause** (how *could* it have got there? List the possibilities), **Impact**, **Prevention / lessons learned**.

   <details><summary>Why this step</summary>

   The report is the difference between deleting a weird pod and explaining how it got there.
   </details>

## Check

```bash
./scripts/check.sh 11
```

<details><summary>Hint: what gives it away?</summary>

The namespace name sounds legitimate ("monitoring"). Look at the environment variables (`POOL_URL`, `WALLET`) and the log lines. "stratum+tcp" is the protocol used by mining pools.
</details>

<details><summary>Hint: root cause possibilities</summary>

Who could create deployments? Think back: a cluster-admin service account token reachable through a command-injection bug (tickets 05 and 08), a leaked credential (ticket 02), or a compromised CI pipeline (ticket 06). In a real incident you'd check the Kubernetes **audit logs** to see who created it.
</details>

<details><summary>Hint: prevention</summary>

Your Kyverno policies (ticket 10) plus an *allow-list of trusted image registries*; runtime detection (for example **Falco**) to alert on suspicious processes; resource quotas per namespace; egress NetworkPolicies so pods can't reach mining pools.
</details>
