// Mission data for the lab dashboard. DATA ONLY: nothing here runs anything.
//
// The ticket text stays in tickets/*.md (one source of truth, readable in the editor and
// on GitHub Pages). This file adds the structured fields the dashboard needs: which section
// a ticket belongs to, which automated check and which incident script go with it.
// test/missions.test.js checks every field against the ticket files and scripts/check.sh,
// so this file cannot silently drift from the tickets.
//
// Same module pattern as the-last-sysadmin: the file loads in Node (tests, server) and,
// if ever needed, in the browser as window.LabMissions.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LabMissions = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SECTIONS = [
    { id: 'start', title: 'Orientation', intro: 'Get to know ShopFast: the app, the cluster and what looks risky.' },
    { id: 'secrets', title: 'Secrets', intro: 'Passwords in the code and a cloud key in git history.' },
    { id: 'supply', title: 'Dependencies & image', intro: 'Known-vulnerable libraries and a container image built in a hurry.' },
    { id: 'code', title: 'Code & pipeline', intro: 'Injection bugs, then CI gates so they cannot come back.' },
    { id: 'cluster', title: 'Kubernetes hardening', intro: 'Pod security, least-privilege RBAC, network segmentation and policy as code.' },
    { id: 'runtime', title: 'Runtime incident', intro: 'Something is running that should not be.' },
    { id: 'attacks', title: 'Supply chain under attack (2026)', intro: 'Two attacks from this year: a pull request that steals a token, and a package that runs at every Python start.' },
    { id: 'vulnresp', title: 'Vulnerability response', intro: 'Monday morning advisories: SBOM, VEX and the EU Cyber Resilience Act.' },
    { id: 'supplychain', title: 'Supply chain integrity', intro: 'Sign what you ship and only run what you signed.' },
    { id: 'iac', title: 'Infrastructure as code', intro: 'Misconfigurations in Terraform and other IaC before they reach the cloud.' },
    { id: 'secretsmgmt', title: 'Secrets management', intro: 'Pull credentials from an external store instead of committing them.' },
    { id: 'pipeline', title: 'CI/CD on a real app', intro: 'Take the gates you built and apply them to a repository you already have.' },
    { id: 'design', title: 'Think first', intro: 'A threat model, then proof of where an artifact came from.' },
    { id: 'career', title: 'Capstone', intro: 'Turn the work into evidence an employer can see.' },
  ];

  // kind: 'ticket' | 'incident' (has a simulation script) | 'capstone'
  // check: the argument for ./scripts/check.sh, or null when the ticket has no automated check
  // incident: { script, verb } — verb is how the ticket describes running it
  const MISSIONS = [
    { id: '00', section: 'start', kind: 'ticket', title: 'Welcome aboard (orientation)', from: 'Priya (Engineering Manager)', priority: 'Normal', ticket: 'tickets/00-orientation.md', check: null, incident: null, tools: ['kubectl', 'curl'] ,
      visuals: { points: ["A container packages the app; a pod runs it; a Deployment keeps pods running; a Service gives a stable name; a namespace is a boundary."], diagrams: ["visuals/00-orientation.svg"] } },
    { id: '01', section: 'secrets', kind: 'ticket', title: 'Passwords in the source code', from: 'Security audit finding', priority: 'High', ticket: 'tickets/01-secrets-in-code.md', check: '01', incident: null, tools: ['gitleaks'] ,
      visuals: { points: ["A secret in source is already compromised — rotate it.", "Read secrets from the environment; fail closed if they are missing.", "Scanners help but can miss human-chosen passwords."], diagrams: ["visuals/01-secrets.svg"] } },
    { id: '02', section: 'secrets', kind: 'incident', title: 'INCIDENT: possible cloud key leak', from: 'Automated alert → on-call (you)', priority: 'Critical', ticket: 'tickets/02-leaked-key-incident.md', check: '02', incident: { script: 'incidents/02-leaked-key.sh', verb: 'Start the simulation' }, tools: ['gitleaks', 'git'] ,
      visuals: { points: ["Git history is forever; a later commit does not un-leak a key.", "Revoke and rotate first, then investigate use.", "Prefer short-lived credentials (OIDC) over static keys."], diagrams: ["visuals/02-leaked-key.svg"] } },
    { id: '03', section: 'supply', kind: 'ticket', title: 'Our dependencies are ancient', from: 'Priya', priority: 'High', ticket: 'tickets/03-vulnerable-dependencies.md', check: '03', incident: null, tools: ['trivy'] ,
      visuals: { points: ["Old dependencies are a common source of known vulnerabilities.", "Scan with Trivy and upgrade; remove unused packages.", "Re-run tests after every change."], diagrams: ["visuals/03-deps.svg"] } },
    { id: '04', section: 'supply', kind: 'ticket', title: 'The container image is a liability', from: 'Platform team', priority: 'High', ticket: 'tickets/04-harden-dockerfile.md', check: '04', incident: null, tools: ['docker', 'trivy'] ,
      visuals: { points: ["Do not run as root; do not bake secrets into the image.", "Use a slim base and a .dockerignore to shrink the attack surface.", "Pin a non-root USER and drop unnecessary tools."], diagrams: ["visuals/04-dockerfile.svg"] } },
    { id: '05', section: 'code', kind: 'ticket', title: 'Bug bounty report: injection flaws', from: 'External security researcher (via bug bounty)', priority: 'Critical', ticket: 'tickets/05-code-vulnerabilities.md', check: '05', incident: null, tools: ['semgrep', 'curl'],
      visuals: {
        points: [
          'User input must never be concatenated into a SQL query or a shell command.',
          'Use parameterized queries (or an ORM) so the database treats input as data, not code.',
          'Validate and allow-list hostnames/IPs before any system call; prefer libraries over shelling out.',
          'Delete debug endpoints and turn off Flask debug mode in production.',
        ],
        diagrams: ['visuals/05-sqli.jpg'],
        animation: 'visuals/05-sqli.mp4',
      } },
    { id: '06', section: 'code', kind: 'ticket', title: 'Shift left: security gates in CI', from: 'Priya', priority: 'High', ticket: 'tickets/06-pipeline-security-gates.md', check: '06', incident: null, tools: ['GitHub Actions', 'gitleaks', 'semgrep', 'trivy'] ,
      visuals: { points: ["Gates on every push/PR stop secrets, injection, and known vulns from landing.", "Pin actions to full commit SHAs.", "Least-privilege permissions on the workflow token."], diagrams: ["visuals/06-ci.svg"] } },
    { id: '07', section: 'cluster', kind: 'ticket', title: 'The pod can take over the node', from: 'Platform team', priority: 'Critical', ticket: 'tickets/07-harden-deployment.md', check: '07', incident: null, tools: ['kubectl', 'Pod Security'],
      visuals: {
        points: [
          'A privileged container or one with hostPath can escape to the node.',
          'Drop all capabilities, run as non-root, set allowPrivilegeEscalation: false, and use a read-only root filesystem.',
          'Set CPU/memory limits and a RuntimeDefault seccomp profile.',
          'Never put passwords in plain env values — use a Secret.',
        ],
        diagrams: ['visuals/07-pod-security.jpg'],
      } },
    { id: '08', section: 'cluster', kind: 'incident', title: 'Stolen service account token', from: 'Red team exercise report', priority: 'Critical', ticket: 'tickets/08-rbac-least-privilege.md', check: '08', incident: { script: 'incidents/08-stolen-token.sh', verb: 'Reproduce the attack' }, tools: ['kubectl auth can-i'] ,
      visuals: { points: ["An app that does not call the API needs no RBAC.", "Remove cluster-admin; do not auto-mount the service account token.", "Verify with kubectl auth can-i."], diagrams: ["visuals/08-rbac.svg"] } },
    { id: '09', section: 'cluster', kind: 'ticket', title: 'Everything can talk to everything', from: 'Payments team', priority: 'High', ticket: 'tickets/09-network-policies.md', check: '09', incident: null, tools: ['NetworkPolicy'],
      visuals: {
        points: [
          'By default, every pod can talk to every other pod.',
          'Start with a default-deny NetworkPolicy, then allow only the paths you need.',
          'Label pods carefully so policies can select the right traffic (e.g. app=checkout → payments).',
          'Test both directions: what should be blocked and what must still work.',
        ],
        diagrams: ['visuals/09-networkpolicy.jpg'],
      } },
    { id: '10', section: 'cluster', kind: 'ticket', title: 'Make the rules enforce themselves', from: 'Priya', priority: 'Normal', ticket: 'tickets/10-policy-as-code.md', check: '10', incident: null, tools: ['Kyverno'] ,
      visuals: { points: ["Admission policies reject insecure workloads before they run.", "Block privileged, :latest, and pods without limits.", "The hardened ShopFast deployment must still be accepted."], diagrams: ["visuals/10-kyverno.svg"] } },
    { id: '11', section: 'runtime', kind: 'incident', title: 'INCIDENT: "the cluster feels slow"', from: 'Several developers', priority: 'Critical', ticket: 'tickets/11-cryptominer-incident.md', check: '11', incident: { script: 'incidents/11-cryptominer.sh', verb: 'Start the simulation' }, tools: ['kubectl'] ,
      visuals: { points: ["Preserve evidence (YAML, logs, events) before you delete.", "A cryptominer often arrives via over-privileged credentials or a leaked key.", "Write a timeline, root cause, and prevention."], diagrams: ["visuals/11-cryptominer.svg"] } },
    { id: '12', section: 'attacks', kind: 'incident', title: 'The docs-preview workflow', from: 'Priya', priority: 'Critical', ticket: 'tickets/12-docs-preview-workflow.md', check: '12', incident: { script: 'incidents/12-pwn-request.sh', verb: 'See the attack' }, tools: ['zizmor', 'GitHub Actions'] ,
      visuals: { points: ["Untrusted pull-request code must not run with secrets.", "Use pull_request (not pull_request_target) for untrusted code.", "Pass untrusted text only via env:, never into ${{ }} inside a script."], diagrams: ["visuals/12-pwn-request.svg"] } },
    { id: '13', section: 'attacks', kind: 'incident', title: 'A routine pip install', from: 'Marco', priority: 'Critical', ticket: 'tickets/13-routine-pip-install.md', check: '13', incident: { script: 'incidents/13-pth-implant.sh', verb: 'Reproduce what happened' }, tools: ['pip', 'uv'] ,
      visuals: { points: ["A .pth file in a package runs at every Python start.", "Hash-lock dependencies and use require-hashes.", "A cooldown on brand-new uploads reduces supply-chain risk."], diagrams: ["visuals/13-pip.svg"] } },
    { id: '14', section: 'vulnresp', kind: 'ticket', title: 'CVE Monday', from: 'Priya', priority: 'High', ticket: 'tickets/14-cve-monday.md', check: '14', incident: null, tools: ['trivy', 'OpenVEX', 'kubectl'] ,
      visuals: { points: ["An SBOM answers what is in the product; VEX answers whether you are affected.", "The CRA clock starts for actively exploited bugs in what you ship.", "Cluster CVEs are operational, not product reports."], diagrams: ["visuals/14-cve.svg"] } },
    { id: '15', section: 'career', kind: 'capstone', title: 'Capstone: turn this into career evidence', from: 'You, to your future employer', priority: null, ticket: 'tickets/15-capstone-portfolio.md', check: null, incident: null, tools: [] ,
      visuals: { points: ["Your commit history and reports/ folder are the portfolio.", "Show before/after and what you learned.", "A short write-up per ticket is enough."], diagrams: ["visuals/15-capstone.svg"] } },
    { id: '16', section: 'supplychain', kind: 'ticket', title: 'Sign what you ship', from: 'Priya', priority: 'High', ticket: 'tickets/16-sign-what-you-ship.md', check: '16', incident: null, tools: ['cosign', 'Kyverno'] ,
      visuals: { points: ["Sign the image you build; only run what you signed.", "Kyverno verifyImages rejects unsigned images at admission.", "Keep the private key out of the repo."], diagrams: ["visuals/16-cosign.svg"] } },
    { id: '17', section: 'runtime', kind: 'ticket', title: 'Detect it while it is running', from: 'Priya', priority: 'High', ticket: 'tickets/17-falco-runtime.md', check: '17', incident: null, tools: ['Falco', 'Helm'] ,
      visuals: { points: ["Falco watches syscalls and alerts on unexpected behaviour.", "Useful for cryptominers, privilege escalation, and unexpected shells.", "Collect alerts and write a short note on what fired."], diagrams: ["visuals/17-falco.svg"] } },
    { id: '18', section: 'code', kind: 'ticket', title: 'Attack the running app (DAST)', from: 'Priya', priority: 'High', ticket: 'tickets/18-dast.md', check: '18', incident: null, tools: ['ZAP', 'Nuclei'] ,
      visuals: { points: ["DAST attacks the running app, not just the source.", "ZAP or Nuclei against the live service finds what static tools miss.", "Fix findings and re-scan; keep a short note."], diagrams: ["visuals/18-dast.svg"] } },
    { id: '19', section: 'iac', kind: 'ticket', title: 'Scan the infrastructure code', from: 'Priya', priority: 'High', ticket: 'tickets/19-iac-scanning.md', check: '19', incident: null, tools: ['trivy', 'Terraform'] ,
      visuals: { points: ["IaC misconfigurations (public buckets, open SGs, * IAM) are a top breach path.", "trivy config scans Terraform without applying it.", "Fix high/critical findings and note what changed."], diagrams: ["visuals/19-iac.svg"] } },
    { id: '20', section: 'secretsmgmt', kind: 'ticket', title: 'Secrets from outside the cluster', from: 'Priya', priority: 'High', ticket: 'tickets/20-external-secrets.md', check: '20', incident: null, tools: ['External Secrets', 'Helm'] ,
      visuals: { points: ["Kubernetes Secrets are only base64; avoid long-lived secrets in Git.", "External Secrets Operator pulls from a real store at runtime.", "The Deployment must not contain the secret values."], diagrams: ["visuals/20-external-secrets.svg"] } },
    { id: '21', section: 'pipeline', kind: 'ticket', title: 'Secure CI/CD on a real app', from: 'Priya', priority: 'High', ticket: 'tickets/21-cicd-bible-adventures.md', check: '21', incident: null, tools: ['GitHub Actions', 'npm', 'Trivy'] ,
      visuals: { points: ["Match the pipeline to the real stack — this app is Node, not Jekyll.", "Commit a lockfile and use npm ci.", "Pin actions to full SHAs and keep permissions least-privilege.", "Lint and scan before anything deploys."], diagrams: ["visuals/21-cicd.svg"] } },
    { id: '22', section: 'design', kind: 'ticket', title: 'Threat-model ShopFast', from: 'Priya', priority: 'Medium', ticket: 'tickets/22-threat-model.md', check: '22', incident: null, tools: ['STRIDE'] ,
      visuals: { points: ["Say what you protect before you pick another scanner.", "STRIDE is a checklist so you do not skip a class of threat.", "Map each letter to a ticket you already did.", "Pick the one uncovered threat you would fix next."], diagrams: ["visuals/22-threat-model.svg"] } },
    { id: '23', section: 'design', kind: 'ticket', title: 'Provenance and short-lived credentials', from: 'Priya', priority: 'High', ticket: 'tickets/23-provenance-oidc.md', check: '23', incident: null, tools: ['Cosign', 'OIDC'] ,
      visuals: { points: ["A signature says who approved it. An attestation says where it was built.", "cosign attest attaches a signed statement to the image.", "OIDC lets CI assume a cloud role for minutes, with no static key.", "The trust policy must allow only the repo, workflow, and branch you intend."], diagrams: ["visuals/23-provenance.svg"] } },
  ];

  const byId = id => MISSIONS.find(m => m.id === id) || null;

  return { SECTIONS, MISSIONS, byId };
});
