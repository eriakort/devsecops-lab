# Ticket 15: Capstone: turn this into career evidence

**From:** You, to your future employer

> Employers hiring DevSecOps engineers want proof that you can *do* the work. You now have it. Package it.

## Objectives

1. Pick the tickets where your commit history and `reports/` folder already tell a clear story.

   <details><summary>Why this step</summary>

   Employers cannot watch you work. They can read a commit that fixes injection and a short note that says why. You are choosing the evidence, not rewriting the lab.
   </details>

2. For each chosen ticket, make sure a stranger could see: the problem, what you changed, and how you proved it.

   <details><summary>Why this step</summary>

   "I hardened Kubernetes" is a claim. A diff plus a check that passes is evidence. The gap between those two is what this ticket closes.
   </details>

3. Write a one-page overview that ties the pieces together (secrets, pipeline, cluster, incidents).

   <details><summary>Why this step</summary>

   Individual tickets show skills. The overview shows you understand how they connect — which is the senior part.
   </details>

## Where to go next

- **Kubernetes Goat**: more attack scenarios on a cluster like this one
- **Falco**: runtime detection (would have caught ticket 11 automatically)
- **Sigstore / cosign**: signing images and verifying signatures at admission
- **External Secrets / Sealed Secrets**: real secret management
- **CKS certification**: tickets 07–10 cover a good part of its syllabus
