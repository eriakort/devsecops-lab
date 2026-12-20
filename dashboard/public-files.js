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
};

const TICKETS = MISSIONS.map(m => m.ticket);

module.exports = { STATIC, TICKETS };
