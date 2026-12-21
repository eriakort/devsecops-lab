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
    { id: 'career', title: 'Capstone', intro: 'Turn the work into evidence an employer can see.' },
  ];

  // kind: 'ticket' | 'incident' (has a simulation script) | 'capstone'
  // check: the argument for ./scripts/check.sh, or null when the ticket has no automated check
  // incident: { script, verb } — verb is how the ticket describes running it
  const MISSIONS = [
    { id: '00', section: 'start', kind: 'ticket', title: 'Welcome aboard (orientation)', from: 'Priya (Engineering Manager)', priority: 'Normal', ticket: 'tickets/00-orientation.md', check: null, incident: null, tools: ['kubectl', 'curl'] },
    { id: '01', section: 'secrets', kind: 'ticket', title: 'Passwords in the source code', from: 'Security audit finding', priority: 'High', ticket: 'tickets/01-secrets-in-code.md', check: '01', incident: null, tools: ['gitleaks'] },
    { id: '02', section: 'secrets', kind: 'incident', title: 'INCIDENT: possible cloud key leak', from: 'Automated alert → on-call (you)', priority: 'Critical', ticket: 'tickets/02-leaked-key-incident.md', check: '02', incident: { script: 'incidents/02-leaked-key.sh', verb: 'Start the simulation' }, tools: ['gitleaks', 'git'] },
    { id: '03', section: 'supply', kind: 'ticket', title: 'Our dependencies are ancient', from: 'Priya', priority: 'High', ticket: 'tickets/03-vulnerable-dependencies.md', check: '03', incident: null, tools: ['trivy'] },
    { id: '04', section: 'supply', kind: 'ticket', title: 'The container image is a liability', from: 'Platform team', priority: 'High', ticket: 'tickets/04-harden-dockerfile.md', check: '04', incident: null, tools: ['docker', 'trivy'] },
    { id: '05', section: 'code', kind: 'ticket', title: 'Bug bounty report: injection flaws', from: 'External security researcher (via bug bounty)', priority: 'Critical', ticket: 'tickets/05-code-vulnerabilities.md', check: '05', incident: null, tools: ['semgrep', 'curl'],
      visuals: {
        points: [
          'User input must never be concatenated into a SQL query or a shell command.',
          'Use parameterized queries (or an ORM) so the database treats input as data, not code.',
          'Validate and allow-list hostnames/IPs before any system call; prefer libraries over shelling out.',
          'Delete debug endpoints and turn off Flask debug mode in production.',
        ],
        diagrams: ['/visuals/05-sqli.jpg'],
        animation: '/visuals/05-sqli.mp4',
      } },
    { id: '06', section: 'code', kind: 'ticket', title: 'Shift left: security gates in CI', from: 'Priya', priority: 'High', ticket: 'tickets/06-pipeline-security-gates.md', check: '06', incident: null, tools: ['GitHub Actions', 'gitleaks', 'semgrep', 'trivy'] },
    { id: '07', section: 'cluster', kind: 'ticket', title: 'The pod can take over the node', from: 'Platform team', priority: 'Critical', ticket: 'tickets/07-harden-deployment.md', check: '07', incident: null, tools: ['kubectl', 'Pod Security'],
      visuals: {
        points: [
          'A privileged container or one with hostPath can escape to the node.',
          'Drop all capabilities, run as non-root, set allowPrivilegeEscalation: false, and use a read-only root filesystem.',
          'Set CPU/memory limits and a RuntimeDefault seccomp profile.',
          'Never put passwords in plain env values — use a Secret.',
        ],
        diagrams: ['/visuals/07-pod-security.jpg'],
      } },
    { id: '08', section: 'cluster', kind: 'incident', title: 'Stolen service account token', from: 'Red team exercise report', priority: 'Critical', ticket: 'tickets/08-rbac-least-privilege.md', check: '08', incident: { script: 'incidents/08-stolen-token.sh', verb: 'Reproduce the attack' }, tools: ['kubectl auth can-i'] },
    { id: '09', section: 'cluster', kind: 'ticket', title: 'Everything can talk to everything', from: 'Payments team', priority: 'High', ticket: 'tickets/09-network-policies.md', check: '09', incident: null, tools: ['NetworkPolicy'],
      visuals: {
        points: [
          'By default, every pod can talk to every other pod.',
          'Start with a default-deny NetworkPolicy, then allow only the paths you need.',
          'Label pods carefully so policies can select the right traffic (e.g. app=checkout → payments).',
          'Test both directions: what should be blocked and what must still work.',
        ],
        diagrams: ['/visuals/09-networkpolicy.jpg'],
      } },
    { id: '10', section: 'cluster', kind: 'ticket', title: 'Make the rules enforce themselves', from: 'Priya', priority: 'Normal', ticket: 'tickets/10-policy-as-code.md', check: '10', incident: null, tools: ['Kyverno'] },
    { id: '11', section: 'runtime', kind: 'incident', title: 'INCIDENT: "the cluster feels slow"', from: 'Several developers', priority: 'Critical', ticket: 'tickets/11-cryptominer-incident.md', check: '11', incident: { script: 'incidents/11-cryptominer.sh', verb: 'Start the simulation' }, tools: ['kubectl'] },
    { id: '12', section: 'attacks', kind: 'incident', title: 'The docs-preview workflow', from: 'Priya', priority: 'Critical', ticket: 'tickets/12-docs-preview-workflow.md', check: '12', incident: { script: 'incidents/12-pwn-request.sh', verb: 'See the attack' }, tools: ['zizmor', 'GitHub Actions'] },
    { id: '13', section: 'attacks', kind: 'incident', title: 'A routine pip install', from: 'Marco', priority: 'Critical', ticket: 'tickets/13-routine-pip-install.md', check: '13', incident: { script: 'incidents/13-pth-implant.sh', verb: 'Reproduce what happened' }, tools: ['pip', 'uv'] },
    { id: '14', section: 'vulnresp', kind: 'ticket', title: 'CVE Monday', from: 'Priya', priority: 'High', ticket: 'tickets/14-cve-monday.md', check: '14', incident: null, tools: ['trivy', 'OpenVEX', 'kubectl'] },
    { id: '15', section: 'career', kind: 'capstone', title: 'Capstone: turn this into career evidence', from: 'You, to your future employer', priority: null, ticket: 'tickets/15-capstone-portfolio.md', check: null, incident: null, tools: [] },
    { id: '16', section: 'supplychain', kind: 'ticket', title: 'Sign what you ship', from: 'Priya', priority: 'High', ticket: 'tickets/16-sign-what-you-ship.md', check: '16', incident: null, tools: ['cosign', 'Kyverno'] },
    { id: '17', section: 'runtime', kind: 'ticket', title: 'Detect it while it is running', from: 'Priya', priority: 'High', ticket: 'tickets/17-falco-runtime.md', check: '17', incident: null, tools: ['Falco', 'Helm'] },
    { id: '18', section: 'code', kind: 'ticket', title: 'Attack the running app (DAST)', from: 'Priya', priority: 'High', ticket: 'tickets/18-dast.md', check: '18', incident: null, tools: ['ZAP', 'Nuclei'] },
    { id: '19', section: 'iac', kind: 'ticket', title: 'Scan the infrastructure code', from: 'Priya', priority: 'High', ticket: 'tickets/19-iac-scanning.md', check: '19', incident: null, tools: ['trivy', 'Terraform'] },
    { id: '20', section: 'secretsmgmt', kind: 'ticket', title: 'Secrets from outside the cluster', from: 'Priya', priority: 'High', ticket: 'tickets/20-external-secrets.md', check: '20', incident: null, tools: ['External Secrets', 'Helm'] },
  ];

  const byId = id => MISSIONS.find(m => m.id === id) || null;

  return { SECTIONS, MISSIONS, byId };
});
