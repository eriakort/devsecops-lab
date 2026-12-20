// Test helpers: a fake child process, so runner/server tests never start real commands.
'use strict';
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

function fakeSpawn() {
  const calls = [];
  let nextPid = 4000;
  const spawnImpl = (command, args, options) => {
    const child = new EventEmitter();
    child.pid = nextPid++;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    // test API: finish the "process"
    child.finish = ({ stdout = '', stderr = '', code = 0, signal = null } = {}) => {
      if (stderr) child.stderr.write(stderr);
      if (stdout) child.stdout.write(stdout);
      setImmediate(() => child.emit('close', code, signal));
    };
    calls.push({ command, args, options, child });
    return child;
  };
  return { spawnImpl, calls };
}

const resultJSON = (ticket, ok, results) => JSON.stringify({ ticket, title: `Ticket ${ticket} - Test`, ok, failed: results.filter(r => r.status === 'FAIL').length, results }) + '\n';
const waitFor = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('timed out waiting');
};

module.exports = { fakeSpawn, resultJSON, waitFor };
