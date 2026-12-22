# Ticket 22: Threat-model ShopFast

**From:** Priya  
**Priority:** Medium

> Scanners find bugs. A threat model decides which bugs matter. Before you add another tool, write down what ShopFast is, who would attack it, and what you have already closed.

## This really happens

A team installs five scanners and still cannot answer “what are we actually protecting?” Senior work starts with that question. STRIDE is a simple checklist so you do not stare at a blank page.

## Objectives

1. In `reports/22-threat-model.md`, describe ShopFast in five lines: what it does, what data it holds, who uses it, what must not leak, what must not go down.

   <details><summary>Why this step</summary>

   Every later control (network policy, RBAC, signing) is a response to something in this paragraph. If you cannot say what you are protecting, you cannot tell whether a finding matters.
   </details>

2. For each STRIDE letter, name one realistic threat against ShopFast and the ticket that already addresses it (or “not covered”).

   - **S**poofing
   - **T**ampering
   - **R**epudiation
   - **I**nformation disclosure
   - **D**enial of service
   - **E**levation of privilege

   <details><summary>Why this step</summary>

   STRIDE is not a methodology you must follow forever. It is a way to notice the class you forgot. Mapping each letter to a ticket you already did shows the lab is one system, not 20 separate exercises.
   </details>

3. Pick the one uncovered threat you would fix next, and say why it outranks the others.

   <details><summary>Why this step</summary>

   Prioritisation is the senior part. “We should do everything” is not a plan. One next ticket, with a reason, is.
   </details>

## Check

```bash
./scripts/check.sh 22
```

The check only looks at your report. There is no cluster change.

<details><summary>Hint: a starting map</summary>

Spoofing → ticket 08 (stolen token) or 12 (CI token). Tampering → 05 (injection) or 16 (unsigned image). Information disclosure → 01 and 02 (secrets). Elevation → 07 (privileged pod). Denial of service → 07 (no limits) or 11 (miner). Repudiation is the one most labs skip: who deployed this image, and can you prove it? That is ticket 23.
</details>
