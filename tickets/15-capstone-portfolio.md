# Ticket 15: Capstone: turn this into career evidence

**From:** You, to your future employer

> Employers hiring DevSecOps engineers want proof that you can *do* the work. You now have it. Package it.

## Objectives

1. **Reset and replay.** Run `./scripts/lab-reset.sh`, then redo the hardening from memory, using only the tickets (no solutions). Time yourself.
2. **Write a case study** (`reports/15-case-study.md`, 1–2 pages):
   - The starting state: what was wrong (use your ticket 00 list. How much did you spot on day one?)
   - What you changed, grouped by layer: code → dependencies → image → pipeline → cluster → runtime
   - Before/after numbers: image size, CVE count, `kubectl auth can-i` results
   - The two incidents, and what you'd do differently
3. **Make a public copy** of your work (a new public repo). Remove anything you wouldn't want an employer to see. Link it on your CV and LinkedIn.
4. **Practise explaining it.** For each ticket, be able to answer in two minutes: *"What was the risk, how did you find it, how did you fix it, how do you stop it coming back?"* Interviewers ask exactly that.

## Where to go next

- **Kubernetes Goat**: more attack scenarios on a cluster like this one
- **Falco**: runtime detection (would have caught ticket 11 automatically)
- **Sigstore / cosign**: signing images and verifying signatures at admission
- **External Secrets / Sealed Secrets**: real secret management
- **CKS certification**: tickets 07–10 cover a good part of its syllabus
