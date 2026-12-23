// Action log: every event is printed and written to LOG_DIR, without secrets, rotated by size.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startServer, call, admin, joinPlayers, waitFor, PIN } = require('./helpers');

const readLogs = (dir) => fs.readdirSync(path.join(dir, 'logs')).sort();

test('actions are logged with IP, player and result, secrets are not', async () => {
  const srv = await startServer();
  try {
    const gm = await admin(srv);
    const [p] = await joinPlayers(srv, 1);
    await call(gm, 'admin:start', {});
    await call(p.socket, 'player:life', { delta: -5 });
    await call(gm, 'admin:kick', { id: p.id });
    await call(await srv.connect(), 'admin:auth', { pin: 'wrong-pin' });
    const file = path.join(srv.dir, 'logs', 'vibelife.log');
    await waitFor(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('admin:kick'));
    const log = fs.readFileSync(file, 'utf8');

    // localhost is 127.0.0.1 or ::1, depending on the machine.
    assert.match(log, /^\d{4}-\d\d-\d\dT[\d:.]+Z (127\.0\.0\.1|::1) connected /m);
    assert.match(log, /Z (127\.0\.0\.1|::1) admin admin:auth \{"pin":"\*\*\*"\} → ok/);
    assert.match(log, new RegExp(`Z (127\\.0\\.0\\.1|::1) player "P1" \\(${p.id}\\) player:join \\{"name":"P1",.*\\} → ok`));
    assert.match(log, /player "P1" \([^)]+\) player:life \{"delta":-5\} → ok → life 35/);
    assert.match(log, /admin admin:start \{\} → ok/);
    assert.match(log, new RegExp(`admin admin:kick \\{"id":"${p.id} \\\\"P1\\\\""\\} → ok`));
    assert.match(log, /guest admin:auth \{"pin":"\*\*\*"\} → refused/);
    assert.ok(!log.includes(PIN) && !log.includes('wrong-pin'), 'no PIN in the log');
    assert.ok(!log.includes(p.token), 'no token in the log');
    assert.ok(srv.log().includes('player:life {"delta":-5}'), 'also printed to the console');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

    p.socket.close();
    await waitFor(() => fs.readFileSync(file, 'utf8').includes('disconnected'));
  } finally {
    await srv.stop();
  }
});

test('versions are logged; the console can view the log, others cannot', async () => {
  const srv = await startServer();
  try {
    const version = require('../package.json').version;
    await srv.connect({ auth: { v: '0.0.9' } });
    const gm = await admin(srv);
    const file = path.join(srv.dir, 'logs', 'vibelife.log');
    await waitFor(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('client v0.0.9'));
    const log = fs.readFileSync(file, 'utf8');
    assert.match(log, new RegExp(`server started, new session \\(server v${version.replace(/\./g, '\\.')}, Node v`));
    assert.match(log, new RegExp(`connected \\(client v0\\.0\\.9, server v${version.replace(/\./g, '\\.')};`));

    await call(gm, 'admin:resetAll', {});
    const r = await call(gm, 'admin:log', {});
    assert.equal(r.ok, true);
    assert.match(r.text, /server new session started \(reset\)/);
    assert.equal(r.file, file);
    assert.equal((await call(await srv.connect(), 'admin:log', {})).error, 'err.noAdmin');
  } finally {
    await srv.stop();
  }
});

test('log files rotate: at most 10 files, none over the size limit', async () => {
  const max = 1000;
  const srv = await startServer({ env: { LOG_MAX_BYTES: String(max) } });
  try {
    const gm = await admin(srv);
    const [p] = await joinPlayers(srv, 1);
    await call(gm, 'admin:start', {});
    for (let i = 0; i < 120; i++) await call(p.socket, 'player:life', { delta: i % 2 ? 1 : -1 });
    await waitFor(() => readLogs(srv.dir).includes('vibelife.9.log'));
    for (let i = 0; i < 20; i++) await call(p.socket, 'player:life', { delta: 1 });
    const files = readLogs(srv.dir);
    assert.deepEqual(files, ['vibelife.1.log', 'vibelife.2.log', 'vibelife.3.log', 'vibelife.4.log', 'vibelife.5.log',
      'vibelife.6.log', 'vibelife.7.log', 'vibelife.8.log', 'vibelife.9.log', 'vibelife.log']);
    for (const f of files) assert.ok(fs.statSync(path.join(srv.dir, 'logs', f)).size <= max, f);
    // The oldest lines are gone: the first event (join) is no longer in any file.
    const all = files.map((f) => fs.readFileSync(path.join(srv.dir, 'logs', f), 'utf8')).join('');
    assert.ok(!all.includes('player:join'));
  } finally {
    await srv.stop();
  }
});
