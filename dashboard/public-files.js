// The only files the dashboard server will ever send (the-last-sysadmin's public-files.js
// pattern). URL path -> file, relative to the repository root. Ticket Markdown is reached
// only through /api/missions/<id>/ticket, by mission id, never by a path in the request.
'use strict';

const { MISSIONS } = require('./missions.js');

const STATIC = {
  '/': 'dashboard/index.html',
  '/index.html': 'dashboard/index.html',
  '/style.css': 'dashboard/style.css',
  '/favicon.svg': 'dashboard/favicon.svg',
  '/app.js': 'dashboard/app.js',
  '/markdown-lite.js': 'dashboard/markdown-lite.js',

  '/visuals/00-orientation.svg': 'dashboard/visuals/00-orientation.svg',
  '/visuals/01-secrets.svg': 'dashboard/visuals/01-secrets.svg',
  '/visuals/02-leaked-key.svg': 'dashboard/visuals/02-leaked-key.svg',
  '/visuals/03-deps.svg': 'dashboard/visuals/03-deps.svg',
  '/visuals/04-dockerfile.svg': 'dashboard/visuals/04-dockerfile.svg',
  '/visuals/05-sqli.jpg': 'dashboard/visuals/05-sqli.jpg',
  '/visuals/05-sqli.mp4': 'dashboard/visuals/05-sqli.mp4',
  '/visuals/06-ci.svg': 'dashboard/visuals/06-ci.svg',
  '/visuals/07-pod-security.jpg': 'dashboard/visuals/07-pod-security.jpg',
  '/visuals/08-rbac.svg': 'dashboard/visuals/08-rbac.svg',
  '/visuals/09-networkpolicy.jpg': 'dashboard/visuals/09-networkpolicy.jpg',
  '/visuals/10-kyverno.svg': 'dashboard/visuals/10-kyverno.svg',
  '/visuals/11-cryptominer.svg': 'dashboard/visuals/11-cryptominer.svg',
  '/visuals/12-pwn-request.svg': 'dashboard/visuals/12-pwn-request.svg',
  '/visuals/13-pip.svg': 'dashboard/visuals/13-pip.svg',
  '/visuals/14-cve.svg': 'dashboard/visuals/14-cve.svg',
  '/visuals/15-capstone.svg': 'dashboard/visuals/15-capstone.svg',
  '/visuals/16-cosign.svg': 'dashboard/visuals/16-cosign.svg',
  '/visuals/17-falco.svg': 'dashboard/visuals/17-falco.svg',
  '/visuals/18-dast.svg': 'dashboard/visuals/18-dast.svg',
  '/visuals/19-iac.svg': 'dashboard/visuals/19-iac.svg',
  '/visuals/20-external-secrets.svg': 'dashboard/visuals/20-external-secrets.svg',
  '/visuals/21-cicd.svg': 'dashboard/visuals/21-cicd.svg',
  '/visuals/22-threat-model.svg': 'dashboard/visuals/22-threat-model.svg',
  '/visuals/23-provenance.svg': 'dashboard/visuals/23-provenance.svg',
};

const TICKETS = MISSIONS.map(m => m.ticket);

// What a browser gets for each mission: commands, never file paths. Used by the server's
// /api/missions and by build-static.js, so both always send the same shape.
const publicMission = (m, available = true) => ({
  id: m.id, section: m.section, kind: m.kind, title: m.title, from: m.from, priority: m.priority, tools: m.tools,
  check: m.check ? { command: './scripts/check.sh ' + m.check } : null,
  incident: m.incident ? { command: './' + m.incident.script, verb: m.incident.verb } : null,
  visuals: m.visuals || null,
  available,
});

module.exports = { STATIC, TICKETS, publicMission };
