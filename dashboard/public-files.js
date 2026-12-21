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
  '/visuals/05-sqli.jpg': 'dashboard/visuals/05-sqli.jpg',
  '/visuals/05-sqli.mp4': 'dashboard/visuals/05-sqli.mp4',
  '/visuals/07-pod-security.jpg': 'dashboard/visuals/07-pod-security.jpg',
  '/visuals/09-networkpolicy.jpg': 'dashboard/visuals/09-networkpolicy.jpg',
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
