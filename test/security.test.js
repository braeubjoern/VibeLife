// Protection against other web pages, PIN guessing, broken or hostile messages.
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');
const { startServer, call, nextState, admin, joinPlayers, AVATARS, PIN } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.stop());

test('pages answer with security headers', async () => {
  for (const p of ['/', '/play', '/dash', '/admin', '/about', '/licenses.txt', '/healthz']) {
    const r = await fetch(srv.url + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self';/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-powered-by'), null);
  }
  for (const p of ['/socket.io/socket.io.js', '/fonts/cinzel/files/cinzel-latin-700-normal.woff2', '/css/play.css', '/licenses.json',
    '/table.js', '/pwa.js', '/sw.js', '/img/icon-192.png', '/img/apple-touch-icon.png']) {
    assert.equal((await fetch(srv.url + p)).status, 200, p);
  }
  for (const p of ['/play', '/admin', '/play.js', '/css/play.css']) {
    assert.equal((await fetch(srv.url + p)).headers.get('cache-control'), 'no-cache', `${p} is revalidated`);
  }
  const mf = await fetch(srv.url + '/manifest.webmanifest');
  assert.match(mf.headers.get('content-type'), /application\/manifest\+json/);
  assert.equal((await mf.json()).start_url, '/play');
  assert.match((await fetch(srv.url + '/fonts/cinzel/files/cinzel-latin-700-normal.woff2')).headers.get('cache-control'), /max-age=2592000/);
  assert.equal((await fetch(srv.url + '/nope')).status, 404);
  assert.equal((await fetch(srv.url + '/%2e%2e/server.js')).status, 404);
  assert.equal((await fetch(srv.url + '/fonts/../../server.js')).status, 404);
});

// fetch() does not allow setting Host, so plain http.
const getWithHost = (host, p = '/api/join-info') => new Promise((resolve, reject) => {
  require('http').get({ port: srv.port, path: p, headers: { host } }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  }).on('error', reject);
});

test('join info: QR code for /play, a forged Host header is not used', async () => {
  const r = await getWithHost('192.0.2.7:8080');
  const j = JSON.parse(r.body);
  assert.equal(j.url, 'http://192.0.2.7:8080/play');
  assert.match(j.svg, /^<svg/);
  const bad = await getWithHost('evil.example"><script>');
  assert.equal(bad.status, 403);
  assert.doesNotMatch(bad.body, /evil|script/);
});

test('DNS rebinding: only names of the local network are answered', async () => {
  for (const host of ['localhost:1', '127.0.0.1:1', '[::1]:1', '192.168.178.20:3000', 'vibelife.local:3000',
    'vibelife.fritz.box', 'vibelife:3000', 'nas.lan', 'pi.home.arpa']) {
    assert.equal((await getWithHost(host, '/healthz')).status, 200, host);
  }
  for (const host of ['evil.example:3000', 'vibelife.local.evil.com', '192.168.1.5.nip.io', 'localhost.evil.com']) {
    assert.equal((await getWithHost(host, '/healthz')).status, 403, host);
  }
  // A page whose own domain points at the server: Origin and Host match, the socket is still refused.
  const rebound = io(srv.url, { transports: ['websocket'], forceNew: true, reconnection: false,
    extraHeaders: { host: `evil.example:${srv.port}`, origin: `http://evil.example:${srv.port}` } });
  await new Promise((resolve, reject) => {
    rebound.once('connect', () => reject(new Error('rebound page connected')));
    rebound.once('connect_error', resolve);
  });
  rebound.close();
});

test('ALLOWED_HOSTS adds own names', async () => {
  const own = await startServer({ env: { ALLOWED_HOSTS: 'game.example.net, .myhome' } });
  try {
    const get = (host) => new Promise((resolve, reject) => {
      require('http').get({ port: own.port, path: '/healthz', headers: { host } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    assert.equal(await get('game.example.net'), 200);
    assert.equal(await get('tv.myhome:3000'), 200);
    assert.equal(await get('other.example.net'), 403);
  } finally {
    await own.stop();
  }
});

test('own address: from ALLOWED_HOSTS or the console, used in links and QR codes, reachable and allowed as origin', async () => {
  const get = (port, host, path = '/healthz') => new Promise((resolve, reject) => {
    require('http').get({ port, path, headers: { host } }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; }).on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
  const joinInfo = async (s) => JSON.parse((await get(s.port, `192.168.1.5:${s.port}`, '/api/join-info')).body);
  // What the entry becomes in links; names of the local network keep the detected address.
  for (const [ALLOWED_HOSTS, want] of [
    ['.myhome, Game.example.net', 'https://game.example.net'],
    ['game.example.net:8443', 'https://game.example.net:8443'],
    ['http://game.example.net:3000/', 'http://game.example.net:3000'],
    ['192.168.1.9, vibelife.fritz.box, nas', null],
  ]) {
    const s = await startServer({ env: { ALLOWED_HOSTS } });
    try {
      const info = await joinInfo(s);
      assert.equal(info.url, `${want || `http://192.168.1.5:${s.port}`}/play`, ALLOWED_HOSTS);
      if (want) assert.equal((await get(s.port, new URL(want).host)).status, 200);
    } finally { await s.stop(); }
  }

  let own = await startServer({ env: { ALLOWED_HOSTS: 'game.example.net' } });
  try {
    let gm = await admin(own);
    for (const bad of ['ftp://a.example', 'https://a.example/path', 'https://u:p@a.example', 'a b', 'javascript:alert(1)', 'https://a.example?x', '-a.example', 'x'.repeat(300), 'https://', 'https:', {}, 'a.example:99999']) {
      assert.deepEqual(await call(gm, 'admin:settings', { publicUrl: bad }), { error: 'err.ownUrlInvalid' }, String(bad));
    }
    assert.equal((await get(own.port, 'magic.example.org')).status, 403);
    assert.deepEqual(await call(gm, 'admin:settings', { publicUrl: 'Magic.example.org/' }), { ok: true });
    await nextState(gm, (st) => st.ownAddress === 'https://magic.example.org');
    const [p] = await joinPlayers(own, 1);
    assert.match((await call(gm, 'admin:claimCode', { id: p.id })).url, /^https:\/\/magic\.example\.org\/play\?claim=/);

    // Kept across a restart, while the saved session still waits for the decision.
    const dir = own.dir;
    await own.stop();
    own = await startServer({ dir, env: { ALLOWED_HOSTS: 'game.example.net' } });
    const info = await joinInfo(own);
    assert.equal(info.url, 'https://magic.example.org/play');
    assert.equal(info.dashUrl, 'https://magic.example.org/dash');
    assert.equal(info.localUrl, null);
    assert.equal((await get(own.port, 'magic.example.org')).status, 200);
    assert.equal((await get(own.port, 'game.example.net')).status, 200, 'the one from the environment still works');
    // A proxy that passes its own Host header on: the origin is the own address.
    const s = io(own.url, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { origin: 'https://magic.example.org' } });
    await new Promise((resolve, reject) => { s.once('connect', resolve); s.once('connect_error', reject); });
    s.close();

    gm = await admin(own);
    await call(gm, 'admin:restore', { restore: false });
    gm = await admin(own);
    assert.deepEqual(await call(gm, 'admin:settings', { publicUrl: '' }), { ok: true });
    assert.equal((await joinInfo(own)).url, 'https://game.example.net/play', 'empty = back to the environment');
    assert.equal((await get(own.port, 'magic.example.org')).status, 403);
  } finally { await own.stop(); }
});

test('other web pages cannot open a socket', async () => {
  const foreign = io(srv.url, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { origin: 'http://evil.example' } });
  await new Promise((resolve, reject) => {
    foreign.once('connect', () => reject(new Error('foreign origin connected')));
    foreign.once('connect_error', resolve);
  });
  foreign.close();
  const same = await srv.connect({ extraHeaders: { origin: srv.url } });
  assert.ok(same.connected);
});

test('game master actions need the PIN', async () => {
  const s = await srv.connect();
  for (const ev of ['admin:start', 'admin:resetAll', 'admin:kick', 'admin:life', 'admin:settings', 'admin:claimCode']) {
    assert.equal((await call(s, ev, {})).error, 'err.noAdmin', ev);
  }
  assert.deepEqual(await call(s, 'admin:auth', { pin: 'x'.repeat(65) }), { ok: false });
});

test('PIN guessing is locked out after 5 attempts', async () => {
  const own = await startServer();
  try {
    const s = await own.connect();
    for (let i = 0; i < 5; i++) assert.deepEqual(await call(s, 'admin:auth', { pin: '000' + i }), { ok: false });
    const locked = await call(s, 'admin:auth', { pin: PIN });
    assert.equal(locked.error, 'err.pinLocked', 'even the right PIN waits');
    assert.equal(locked.params.s, 30);
    assert.deepEqual(await call(s, 'admin:auth', { pin: '' }), { ok: false }, 'logging out is not an attempt');
  } finally {
    await own.stop();
  }
});

test('PIN lockout behind a proxy: per device only for a trusted proxy', async () => {
  const wrong = async (own, fwd, n) => {
    const s = await own.connect({ extraHeaders: { 'x-forwarded-for': fwd } });
    for (let i = 0; i < n; i++) await call(s, 'admin:auth', { pin: '0000' });
    return call(s, 'admin:auth', { pin: PIN });
  };
  const right = async (own, fwd) => call(await own.connect({ extraHeaders: { 'x-forwarded-for': fwd } }), 'admin:auth', { pin: PIN });
  const trusted = await startServer({ env: { TRUSTED_PROXIES: 'nonsense/99, 127.0.0.0/8, ::1' } });
  try {
    assert.match(trusted.log(), /TRUSTED_PROXIES: "nonsense\/99"/);
    assert.equal((await wrong(trusted, '192.0.2.1', 5)).error, 'err.pinLocked');
    assert.deepEqual(await right(trusted, '192.0.2.2'), { ok: true }, 'another device is not affected');
    assert.equal((await right(trusted, '192.0.2.9, 192.0.2.1')).error, 'err.pinLocked', 'a made-up address in front does not help');
  } finally {
    await trusted.stop();
  }
  const plain = await startServer();
  try {
    assert.equal((await wrong(plain, '192.0.2.1', 5)).error, 'err.pinLocked');
    assert.equal((await right(plain, '192.0.2.2')).error, 'err.pinLocked', 'the header is not believed without the setting');
  } finally {
    await plain.stop();
  }
});

test('reverse proxy: recognised at a login with the right PIN, kept over a restart', async () => {
  const via = (own, fwd) => own.connect({ extraHeaders: { 'x-forwarded-for': fwd } });
  const wrong = async (own, fwd, n) => {
    const s = await via(own, fwd);
    for (let i = 0; i < n; i++) await call(s, 'admin:auth', { pin: 'no' });
    return call(s, 'admin:auth', { pin: PIN });
  };
  const login = async (own, fwd) => call(await via(own, fwd), 'admin:auth', { pin: PIN });
  let own = await startServer();
  try {
    const file = path.join(own.dir, 'proxy.json');
    await call(await own.connect(), 'admin:auth', { pin: PIN });
    await login(own, 'nonsense');
    await call(await via(own, '192.0.2.1'), 'admin:auth', { pin: 'no' });
    assert.ok(!fs.existsSync(file), 'not without the header, an address in it and the right PIN');
    assert.deepEqual(await login(own, '192.0.2.1'), { ok: true });
    assert.match(JSON.parse(fs.readFileSync(file, 'utf8')).address, /^(127\.0\.0\.1|::1)$/);
    assert.equal((await wrong(own, '192.0.2.1', 5)).error, 'err.pinLocked');
    assert.deepEqual(await login(own, '192.0.2.2'), { ok: true }, 'another device is not affected');

    await own.stop();
    own = await startServer({ dir: own.dir });
    assert.equal((await wrong(own, '192.0.2.1', 5)).error, 'err.pinLocked');
    assert.deepEqual(await login(own, '192.0.2.2'), { ok: true }, 'still known after a restart');

    // Made-up addresses: one wrong PIN each stays below the limit per device, not below the common one.
    for (let i = 0; i < 50; i++) await call(await via(own, `198.51.100.${i}`), 'admin:auth', { pin: 'no' });
    assert.equal((await login(own, '192.0.2.3')).error, 'err.pinLocked', 'all devices behind the proxy together');
    assert.deepEqual(await call(await own.connect(), 'admin:auth', { pin: PIN }), { ok: true }, 'the direct way stays open');
  } finally {
    await own.stop();
  }
});

// The PINs that must not show up in admin.json contain letters that a hex hash cannot contain by chance.
test('first PIN: only from this computer, stored hashed with private file rights', async () => {
  const own = await startServer({ env: { ADMIN_PIN: '' } });
  try {
    // A foreign domain (DNS rebinding) cannot even connect; a local name other than localhost may
    // connect, but is not "this computer".
    const rebound = io(own.url, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { host: 'evil.example' } });
    await new Promise((resolve, reject) => {
      rebound.once('connect', () => reject(new Error('foreign Host connected')));
      rebound.once('connect_error', resolve);
    });
    rebound.close();
    const remote = await own.connect({ extraHeaders: { host: 'vibelife.local' } });
    assert.equal(remote.last.pinSetup, true);
    assert.equal((await call(remote, 'admin:setupPin', { pin: 'pin-9999' })).error, 'err.pinLocal', 'not localhost in Host');
    const proxied = await own.connect({ extraHeaders: { 'x-forwarded-for': '192.0.2.1' } });
    assert.equal((await call(proxied, 'admin:setupPin', { pin: 'pin-9999' })).error, 'err.pinLocal', 'through a reverse proxy');
    for (const h of ['x-real-ip', 'forwarded', 'x-forwarded-proto', 'via']) {
      const s = await own.connect({ extraHeaders: { [h]: 'x' } });
      assert.equal((await call(s, 'admin:setupPin', { pin: 'pin-9999' })).error, 'err.pinLocal', h);
    }
    const local = await own.connect();
    assert.equal((await call(local, 'admin:setupPin', { pin: '12' })).error, 'err.pinShort');
    assert.deepEqual(await call(local, 'admin:setupPin', { pin: 'pin-9999' }), { ok: true });
    assert.equal((await call(local, 'admin:setupPin', { pin: '8888' })).error, 'err.pinExists');
    const file = path.join(own.dir, 'admin.json');
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(rec.hash && !JSON.stringify(rec).includes('pin-9999'), 'PIN not stored in plain text');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(await call(await own.connect(), 'admin:auth', { pin: 'pin-9999' }), { ok: true });
  } finally {
    await own.stop();
  }
});

test('first PIN: with an own https address only from the environment', async () => {
  const own = await startServer({ env: { ADMIN_PIN: '', ALLOWED_HOSTS: 'game.example.net' } });
  try {
    // A proxy on this machine that adds no headers looks like a local browser.
    const bare = await own.connect();
    assert.equal((await call(bare, 'admin:setupPin', { pin: 'pin-9999' })).error, 'err.pinEnvFirst');
    const page = await own.connect({ extraHeaders: { origin: 'https://game.example.net' } });
    assert.equal((await call(page, 'admin:setupPin', { pin: 'pin-9999' })).error, 'err.pinLocal');
  } finally {
    await own.stop();
  }
});

test('INITIAL_PIN: first PIN handed over by the starting program, only while none is stored', async () => {
  const own = await startServer({ env: { ADMIN_PIN: '', INITIAL_PIN: 'pin-4321' } });
  try {
    const s = await own.connect();
    assert.equal(s.last.pinSetup, false);
    assert.deepEqual(await call(s, 'admin:auth', { pin: 'pin-4321' }), { ok: true });
    assert.ok(!fs.readFileSync(path.join(own.dir, 'admin.json'), 'utf8').includes('pin-4321'), 'stored hashed');
  } finally {
    await own.stop();
  }
  const short = await startServer({ env: { ADMIN_PIN: '', INITIAL_PIN: '12' } });
  try {
    assert.equal((await short.connect()).last.pinSetup, true, 'too short: ignored');
  } finally {
    await short.stop();
  }
});

test('changing the PIN: needs the current PIN, logs out other consoles, not with ADMIN_PIN', async () => {
  const own = await startServer({ env: { ADMIN_PIN: '' } });
  try {
    const local = await own.connect();
    assert.deepEqual(await call(local, 'admin:setupPin', { pin: '1111' }), { ok: true });
    assert.equal(local.last.pinFromEnv, false);
    const other = await own.connect();
    assert.deepEqual(await call(other, 'admin:auth', { pin: '1111' }), { ok: true });
    const revoked = new Promise((resolve) => other.once('admin:revoked', resolve));
    const guest = await own.connect();
    assert.equal((await call(guest, 'admin:changePin', { current: '1111', pin: '2222' })).error, 'err.noAdmin');
    assert.equal((await call(local, 'admin:changePin', { current: '0000', pin: '2222' })).error, 'err.pinCurrent');
    assert.equal((await call(local, 'admin:changePin', { current: '1111', pin: '22' })).error, 'err.pinShort');
    assert.deepEqual(await call(local, 'admin:changePin', { current: '1111', pin: '2222' }), { ok: true });
    await revoked;
    assert.equal((await call(other, 'admin:kick', {})).error, 'err.noAdmin', 'other console logged out');
    assert.deepEqual(await call(await own.connect(), 'admin:auth', { pin: '1111' }), { ok: false });
    assert.deepEqual(await call(await own.connect(), 'admin:auth', { pin: '2222' }), { ok: true });
    assert.ok(!fs.readFileSync(path.join(own.dir, 'admin.json'), 'utf8').includes('2222'));
  } finally {
    await own.stop();
  }
  const env = await admin(srv);
  assert.equal(env.last.pinFromEnv, true);
  assert.equal((await call(env, 'admin:changePin', { current: PIN, pin: '5555' })).error, 'err.pinEnv');
});

test('names: control and invisible characters are removed', async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:resetAll');
  const s = await srv.connect();
  await call(s, 'player:join', { name: 'A\u0000b​c‮\n', color: 'red', avatar: AVATARS.ids[0] });
  assert.equal((await nextState(gm, (st) => st.players.length === 1)).players[0].name, 'Abc');
  assert.equal((await call(await srv.connect(), 'player:join', { name: '​​', color: 'blue', avatar: AVATARS.ids[1] })).error, 'err.name');
});

test('broken and hostile payloads are answered with errors, the server keeps running', async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:resetAll');
  const [a] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.equal((await call(gm, 'admin:seat', { seat: 'length', pid: a.id })).error, 'err.seatNotFound');
  assert.equal((await call(gm, 'admin:seatPos', { seat: '__proto__', x: 1, y: 1 })).error, 'err.positionInvalid');
  assert.equal((await call(gm, 'admin:claimCode', null)).error, 'err.playerNotFound');
  assert.equal((await call(gm, 'admin:cmd', { id: a.id, fromId: '__proto__', delta: 5 })).ok, true);
  assert.equal(Object.keys(gm.last.players.find((p) => p.id === a.id).cmd).length, 0);
  const poison = { toString: 1, valueOf: 1 }; // throws when converted to a string or number
  const junk = [null, 42, 'x', [], { delta: {} }, { id: { $ne: 1 } }, { pin: poison },
    Object.fromEntries(['id', 'fromId', 'delta', 'value', 'slot', 'name', 'color', 'avatar', 'team', 'shape', 'action',
      'format', 'startingLife', 'turnTimer', 'language', 'token', 'code', 'on', 'ok'].map((k) => [k, poison]))];
  const events = ['player:hello', 'player:leave', 'player:endTurn', 'admin:seat', 'admin:seatPos', 'admin:kick', 'admin:cmd', 'admin:partner', 'player:claim', 'player:join', 'player:update', 'player:life', 'player:cmd', 'player:partner',
    'player:confirmOrder', 'admin:auth', 'admin:edit', 'admin:team', 'admin:life', 'admin:table', 'admin:turn', 'admin:settings'];
  for (const ev of events) {
    for (const j of junk) {
      const r = await call(gm, ev, j); // every message gets an answer
      assert.equal(typeof r, 'object', ev);
    }
  }
  for (const ev of events) gm.emit(ev); // without data and without callback
  assert.equal((await fetch(srv.url + '/play')).status, 200);
  assert.equal(gm.last.phase, 'running');
});

test('message flood: more than 20 events per second are dropped', async () => {
  const s = await srv.connect();
  let answered = 0;
  for (let i = 0; i < 100; i++) s.emit('player:hello', { token: 'x' }, () => { answered++; });
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(answered <= 20, `answered ${answered}`);
  assert.ok(answered > 0);
});

test('oversized messages close the connection', async () => {
  const s = await srv.connect();
  const closed = new Promise((r) => s.once('disconnect', r));
  s.emit('player:join', { name: 'x'.repeat(100 * 1024) });
  await closed;
  assert.equal((await fetch(srv.url + '/play')).status, 200);
});

test('state file is private', async () => {
  if (process.platform === 'win32') return;
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { animations: true });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(fs.statSync(path.join(srv.dir, 'state.json')).mode & 0o777, 0o600);
});
