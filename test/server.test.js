// Game rules and protocol, against a real server (Socket.IO like the phones and the console).
'use strict';

const { test, before, after } = require('node:test');
const VL = require('../public/common.js');
const assert = require('node:assert/strict');
const { startServer, call, nextState, admin, joinPlayers, COLORS, AVATARS } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.stop());

// Fresh lobby with the default settings before each test that needs one.
async function reset(gm) {
  await call(gm, 'admin:resetAll');
  await call(gm, 'admin:toLobby');
  await call(gm, 'admin:settings', { format: 'commander', cmdAffectsLife: true, autoStart: true, turnTimer: null, directAttack: false });
}
const playerIn = (st, id) => st.players.find((p) => p.id === id);

test('join: validates name, colour and avatar; colours and avatars are unique', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const s = await srv.connect();
  assert.deepEqual(await call(s, 'player:join', { name: '  ', color: 'red', avatar: AVATARS.ids[0] }), { error: 'err.name' });
  assert.deepEqual(await call(s, 'player:join', { name: 'A', color: 'nope', avatar: AVATARS.ids[0] }), { error: 'err.color' });
  assert.deepEqual(await call(s, 'player:join', { name: 'A', color: 'red', avatar: 'nope' }), { error: 'err.avatar' });
  const long = 'x'.repeat(40);
  const r = await call(s, 'player:join', { name: long, color: 'red', avatar: AVATARS.ids[0] });
  assert.ok(r.ok && r.token);
  const st = await nextState(gm, (st) => st.players.length === 1);
  assert.equal(st.players[0].name.length, 28, 'name is cut to 28 characters');
  assert.equal(st.players[0].life, 40);
  assert.equal(st.players[0].token, undefined, 'tokens are never broadcast');

  const t = await srv.connect();
  assert.deepEqual(await call(t, 'player:join', { name: 'B', color: 'red', avatar: AVATARS.ids[1] }), { error: 'err.colorTaken' });
  assert.deepEqual(await call(t, 'player:join', { name: 'B', color: 'blue', avatar: AVATARS.ids[0] }), { error: 'err.avatarTaken' });

  assert.deepEqual(await call(s, 'player:update', { name: 'Anna', color: 'blue' }), { ok: true });
  assert.equal((await nextState(gm, (st) => st.players[0].name === 'Anna')).players[0].color, 'blue');
  assert.deepEqual(await call(s, 'player:leave'), { ok: true });
  await nextState(gm, (st) => st.players.length === 0);
});

test('at most 8 players; no joining once the game runs', async () => {
  const gm = await admin(srv);
  await reset(gm);
  await joinPlayers(srv, 8);
  const ninth = await srv.connect();
  const r = await call(ninth, 'player:join', { name: 'P9', color: COLORS[8], avatar: AVATARS.ids[8] });
  assert.equal(r.error, 'err.maxPlayers');
  await call(gm, 'admin:kick', { id: (await nextState(gm, (st) => st.players.length === 8)).players[7].id });
  assert.deepEqual(await call(gm, 'admin:start'), { ok: true });
  const late = await call(ninth, 'player:join', { name: 'P9', color: COLORS[8], avatar: AVATARS.ids[8] });
  assert.equal(late.error, 'err.running');
});

test('start: random start player, life set to the format', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const ps = await joinPlayers(srv, 3);
  const notAdmin = await call(ps[0].socket, 'admin:start');
  assert.equal(notAdmin.error, 'err.noAdmin');
  await call(gm, 'admin:settings', { format: 'brawl' });
  await call(gm, 'admin:start');
  const st = await nextState(gm, (st) => st.phase === 'running');
  assert.ok(ps.some((p) => p.id === st.startPlayerId));
  assert.ok(st.players.every((p) => p.life === 25));
  const starts = new Set();
  for (let i = 0; i < 30; i++) {
    await call(gm, 'admin:rerollStart');
    starts.add(gm.last.startPlayerId);
  }
  assert.ok(starts.size > 1, 'start player is drawn at random');
});

test('life: only ±1 and ±5, only while the game runs', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  assert.equal((await call(a.socket, 'player:life', { delta: -1 })).error, 'err.notPossible', 'not in the lobby');
  await call(gm, 'admin:start');
  for (const delta of [-5, -1, 1, 5, -5, -5]) assert.deepEqual(await call(a.socket, 'player:life', { delta }), { ok: true });
  for (const delta of [2, -10, 'x', null, 1e9]) assert.equal((await call(a.socket, 'player:life', { delta })).error, 'err.notPossible');
  assert.equal(playerIn(await nextState(gm, (st) => playerIn(st, a.id).life === 30), a.id).life, 30);
});

test('commander damage: per opponent, costs life, 21 eliminates', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  await call(a.socket, 'player:cmd', { fromId: a.id, delta: 1 }); // own commander: ignored
  let st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 3);
  assert.equal(playerIn(st, a.id).life, 37);
  assert.equal(VL.cmdValue(playerIn(st, a.id), a.id), 0);
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: -1 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 2);
  assert.equal(playerIn(st, a.id).life, 38, 'counting down gives life back');
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: -1 });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40, 'not below 0');

  await call(gm, 'admin:cmd', { id: a.id, fromId: b.id, delta: 21 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 21);
  const { isDead, winner } = require('../public/common.js');
  assert.ok(isDead(playerIn(st, a.id), st));
  assert.equal(winner(st).players[0].id, b.id);

  await call(gm, 'admin:settings', { cmdAffectsLife: false });
  await call(gm, 'admin:cmd', { id: b.id, fromId: a.id, delta: 4 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, b.id), a.id) === 4);
  assert.equal(playerIn(st, b.id).life, 40, 'switched off: life stays');
});

test('two commanders: second slot only with partner, switching off returns its damage', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  let st = await nextState(gm, (st) => st.phase === 'running');
  assert.equal(VL.cmdValue(playerIn(st, a.id), b.id, 2), 0, 'no second commander yet');
  await call(b.socket, 'player:partner', { on: true });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id, 2) === 2 && VL.cmdValue(playerIn(st, a.id), b.id) === 1);
  assert.deepEqual(playerIn(st, a.id).cmd[b.id], [1, 2], 'one entry per opponent, one value per commander');
  assert.equal(playerIn(st, a.id).life, 37);
  await call(b.socket, 'player:partner', { on: false });
  st = await nextState(gm, (st) => !playerIn(st, b.id).partner);
  assert.equal(VL.cmdValue(playerIn(st, a.id), b.id, 2), 0);
  assert.equal(playerIn(st, a.id).life, 39);
});

test('poison: ±1 while running, 0–99, in the public state', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  assert.deepEqual(await call(a.socket, 'player:poison', { delta: 1 }), { error: 'err.notPossible' }, 'not in the lobby');
  await call(gm, 'admin:start');
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:poison', { delta: 1 });
  assert.deepEqual(await call(a.socket, 'player:poison', { delta: 5 }), { error: 'err.notPossible' });
  let st = await nextState(gm, (st) => playerIn(st, a.id).poison === 3);
  assert.equal(playerIn(st, a.id).life, 40);
  for (let i = 0; i < 4; i++) await call(a.socket, 'player:poison', { delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).poison === 0);
  assert.equal(playerIn(st, a.id).poison, 0, 'not below 0');
});

test('commander tax: ±2, second slot only with two commanders, no effect on life', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  await call(a.socket, 'player:tax', { slot: 1, delta: 2 });
  await call(a.socket, 'player:tax', { slot: 1, delta: 2 });
  assert.deepEqual(await call(a.socket, 'player:tax', { slot: 1, delta: 1 }), { error: 'err.notPossible' });
  await call(a.socket, 'player:tax', { slot: 2, delta: 2 }); // one commander: ignored
  let st = await nextState(gm, (st) => playerIn(st, a.id).tax[0] === 4);
  assert.deepEqual(playerIn(st, a.id).tax, [4, 0]);
  assert.equal(playerIn(st, a.id).life, 40);
  await call(a.socket, 'player:partner', { on: true });
  await call(a.socket, 'player:tax', { slot: 2, delta: 2 });
  st = await nextState(gm, (st) => playerIn(st, a.id).tax[1] === 2);
  await call(a.socket, 'player:partner', { on: false });
  st = await nextState(gm, (st) => !playerIn(st, a.id).partner);
  assert.deepEqual(playerIn(st, a.id).tax, [4, 0], 'one commander again: the second tax is dropped');
});

test('custom counters: up to three, names checked, values 0–999, kept on a new game', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: 'Energy' }), { ok: true }, 'also in the lobby');
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: '   ' }), { error: 'err.counterName' });
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: 'x'.repeat(17) }), { error: 'err.counterName' });
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: 42 }), { error: 'err.counterName' });
  await call(a.socket, 'player:counterAdd', { name: '  Experience ' });
  await call(a.socket, 'player:counterAdd', { name: 'Rad' });
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: 'Fourth' }), { error: 'err.counterMax' });
  let st = await nextState(gm, (st) => playerIn(st, a.id).counters.length === 3);
  const [energy, exp] = playerIn(st, a.id).counters;
  assert.equal(exp.name, 'Experience');
  assert.equal(energy.value, 0);
  assert.deepEqual(await call(a.socket, 'player:counter', { id: energy.id, delta: 1 }), { error: 'err.notPossible' }, 'values only in the game');
  await call(gm, 'admin:start');
  await call(a.socket, 'player:counter', { id: energy.id, delta: 1 });
  await call(a.socket, 'player:counter', { id: energy.id, delta: 1 });
  await call(a.socket, 'player:counter', { id: exp.id, delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters[0].value === 2);
  assert.equal(playerIn(st, a.id).counters[1].value, 0, 'not below 0');
  await call(a.socket, 'player:poison', { delta: 1 });
  await call(a.socket, 'player:tax', { slot: 1, delta: 2 });
  await call(a.socket, 'player:counterRemove', { id: exp.id });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters.length === 2 && playerIn(st, a.id).poison === 1);
  await call(gm, 'admin:restart');
  st = await nextState(gm, (st) => playerIn(st, a.id).poison === 0);
  const pa = playerIn(st, a.id);
  assert.deepEqual(pa.tax, [0, 0]);
  assert.deepEqual(pa.counters.map((c) => [c.name, c.value]), [['Energy', 0], ['Rad', 0]], 'names kept, values reset');
});

test('game master corrects poison, tax and counters', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  await call(a.socket, 'player:counterAdd', { name: 'Energy' });
  await call(gm, 'admin:start');
  let st = await nextState(gm, (st) => st.phase === 'running');
  const cid = playerIn(st, a.id).counters[0].id;
  assert.deepEqual(await call(gm, 'admin:poison', { id: a.id, delta: 10 }), { ok: true });
  await call(gm, 'admin:tax', { id: a.id, slot: 1, delta: 6 });
  await call(gm, 'admin:counter', { id: a.id, counterId: cid, delta: 4 });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters[0].value === 4);
  assert.equal(playerIn(st, a.id).poison, 10);
  assert.deepEqual(playerIn(st, a.id).tax, [6, 0]);
  assert.ok(VL.isDead(playerIn(st, a.id), st), '10 poison eliminates');
});

test('markers: take, pass on, give back', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  assert.deepEqual(await call(a.socket, 'player:marker', { kind: 'monarch', on: true }), { error: 'err.notPossible' }, 'not in the lobby');
  await call(gm, 'admin:start');
  let st = await nextState(gm, (st) => st.phase === 'running');
  assert.deepEqual(st.markers, { monarch: null, initiative: null });
  assert.deepEqual(await call(a.socket, 'player:marker', { kind: 'monarch', on: true }), { ok: true });
  st = await nextState(gm, (st) => st.markers.monarch === a.id);
  await call(b.socket, 'player:marker', { kind: 'monarch', on: true });
  st = await nextState(gm, (st) => st.markers.monarch === b.id);
  await call(b.socket, 'player:marker', { kind: 'initiative', on: true });
  st = await nextState(gm, (st) => st.markers.initiative === b.id);
  assert.equal(st.markers.monarch, b.id, 'the two markers are independent');
  await call(a.socket, 'player:marker', { kind: 'monarch', on: false });
  assert.deepEqual(await call(a.socket, 'player:marker', { kind: 'bogus', on: true }), { error: 'err.notPossible' });
  await call(b.socket, 'player:marker', { kind: 'monarch', on: false });
  st = await nextState(gm, (st) => st.markers.monarch === null);
  assert.equal(st.markers.initiative, b.id);
  // the game master sets and clears
  assert.deepEqual(await call(gm, 'admin:marker', { kind: 'monarch', id: a.id }), { ok: true });
  st = await nextState(gm, (st) => st.markers.monarch === a.id);
  assert.deepEqual(await call(gm, 'admin:marker', { kind: 'monarch', id: 'nobody' }), { error: 'err.playerNotFound' });
  assert.deepEqual(await call(gm, 'admin:marker', { kind: 'bogus', id: a.id }), { error: 'err.notPossible' });
  await call(gm, 'admin:marker', { kind: 'monarch', id: null });
  await nextState(gm, (st) => st.markers.monarch === null);
});

test('markers: cleared on a new game and when the holder leaves', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 3);
  await call(gm, 'admin:start');
  await nextState(gm, (st) => st.phase === 'running');
  await call(a.socket, 'player:marker', { kind: 'monarch', on: true });
  await call(b.socket, 'player:marker', { kind: 'initiative', on: true });
  await nextState(gm, (st) => st.markers.monarch === a.id && st.markers.initiative === b.id);
  await call(gm, 'admin:kick', { id: a.id });
  let st = await nextState(gm, (st) => !playerIn(st, a.id));
  assert.deepEqual(st.markers, { monarch: null, initiative: b.id }, 'only the leaver\'s marker goes');
  await call(gm, 'admin:restart');
  st = await nextState(gm, (st) => st.markers.initiative === null);
  assert.equal(st.markers.monarch, null);
  await call(b.socket, 'player:marker', { kind: 'monarch', on: true });
  await nextState(gm, (st) => st.markers.monarch === b.id);
  await call(gm, 'admin:toLobby');
  await nextState(gm, (st) => st.phase === 'lobby' && st.markers.monarch === null);
});

test('changes: taps merge within 3 seconds, the console is marked', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  let st = await nextState(gm, (st) => st.phase === 'running');
  assert.deepEqual(st.recent, [], 'a new game starts without changes');
  for (let i = 0; i < 5; i++) await call(a.socket, 'player:life', { delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).life === 35);
  assert.equal(st.recent.length, 1, 'five taps are one entry');
  assert.deepEqual(
    (({ pid, kind, delta, by }) => ({ pid, kind, delta, by }))(st.recent[0]),
    { pid: a.id, kind: 'life', delta: -5, by: a.id },
  );
  assert.ok(st.recent[0].id && st.recent[0].at, 'entries carry id and time');
  await call(gm, 'admin:life', { id: a.id, delta: -3 });
  st = await nextState(gm, (st) => st.recent.length === 2);
  assert.deepEqual(
    (({ pid, kind, delta, by }) => ({ pid, kind, delta, by }))(st.recent[1]),
    { pid: a.id, kind: 'life', delta: -3, by: 'gm' },
  );
  // Every kind is recorded; a clamped no-op is not.
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  await call(a.socket, 'player:poison', { delta: 1 });
  await call(a.socket, 'player:poison', { delta: -1 }); // back to 0: the entry sums to nothing
  await call(a.socket, 'player:poison', { delta: -1 }); // already 0: nothing to record
  await call(a.socket, 'player:tax', { delta: 2 });
  await call(a.socket, 'player:counterAdd', { name: 'Energy' });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters.length === 1);
  const ctrId = playerIn(st, a.id).counters[0].id;
  await call(a.socket, 'player:counter', { id: ctrId, delta: 1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters[0].value === 1);
  assert.deepEqual(
    st.recent.slice(2).map(({ kind, delta, from, slot, ctrId: c }) => ({ kind, delta, from, slot, ctrId: c })),
    [
      { kind: 'cmd', delta: 1, from: b.id, slot: 1, ctrId: undefined },
      { kind: 'tax', delta: 2, from: undefined, slot: 1, ctrId: undefined },
      { kind: 'ctr', delta: 1, from: undefined, slot: undefined, ctrId },
    ],
  );
  // The console setting a value is recorded as the difference.
  await call(gm, 'admin:life', { id: b.id, value: 30 });
  st = await nextState(gm, (st) => playerIn(st, b.id).life === 30);
  assert.deepEqual((({ pid, delta, by }) => ({ pid, delta, by }))(st.recent.at(-1)), { pid: b.id, delta: -10, by: 'gm' });
  // Nothing that can still be undone is dropped (alternating actors, so nothing merges); limits: test/rules.test.js.
  for (let i = 0; i < 12; i++) {
    await call(gm, 'admin:poison', { id: b.id, delta: 1 });
    await call(b.socket, 'player:poison', { delta: 1 });
  }
  st = await nextState(gm, (st) => playerIn(st, b.id).poison === 24);
  assert.equal(st.recent.length, 30);
  await call(gm, 'admin:toLobby');
  st = await nextState(gm, (st) => st.phase === 'lobby');
  assert.deepEqual(st.recent, [], 'back to the lobby clears the changes');
});

test('undo: reverts the player\'s own last change only', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:undo'), { error: 'err.nothingToUndo' });
  for (let i = 0; i < 5; i++) await call(a.socket, 'player:life', { delta: -1 });
  await call(gm, 'admin:life', { id: a.id, delta: -3 });
  await call(b.socket, 'player:life', { delta: -1 });
  let st = await nextState(gm, (st) => playerIn(st, a.id).life === 32 && playerIn(st, b.id).life === 39);
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => playerIn(st, a.id).life === 37);
  assert.equal(playerIn(st, b.id).life, 39, 'other players stay');
  assert.deepEqual(st.recent.map((e) => e.by), ['gm', b.id], 'the undone entry is removed, the undo records nothing');
  assert.deepEqual(await call(a.socket, 'player:undo'), { error: 'err.nothingToUndo' }, 'the console\'s change is not the player\'s');
  // Only the player's own poison: someone else lowering it in between limits the undo to what is left.
  await call(a.socket, 'player:poison', { delta: 1 });
  await call(a.socket, 'player:poison', { delta: 1 });
  await call(gm, 'admin:poison', { id: a.id, delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).poison === 1);
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => playerIn(st, a.id).poison === 0);
  assert.equal(playerIn(st, a.id).poison, 0, 'clamped at 0, never below');
});

test('changes: interleaved taps of two players still merge per player', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  for (let i = 0; i < 3; i++) {
    await call(a.socket, 'player:life', { delta: -1 });
    await call(b.socket, 'player:life', { delta: -1 });
  }
  let st = await nextState(gm, (st) => playerIn(st, a.id).life === 37 && playerIn(st, b.id).life === 37);
  assert.deepEqual(
    st.recent.map(({ pid, delta, by }) => ({ pid, delta, by })),
    [{ pid: a.id, delta: -3, by: a.id }, { pid: b.id, delta: -3, by: b.id }],
    'one entry per player, in time order',
  );
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => playerIn(st, a.id).life === 40);
  assert.equal(playerIn(st, b.id).life, 37, 'the other player stays');
  // The console changing the same player in between splits the taps: undo never skips it.
  await call(a.socket, 'player:life', { delta: -1 });
  await call(gm, 'admin:life', { id: a.id, delta: -1 });
  await call(a.socket, 'player:life', { delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).life === 37);
  assert.deepEqual(
    st.recent.filter((e) => e.pid === a.id).map(({ delta, by }) => ({ delta, by })),
    [{ delta: -1, by: a.id }, { delta: -1, by: 'gm' }, { delta: -1, by: a.id }],
  );
});

test('undo: commander damage gives life back once', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  let st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 3);
  assert.equal(playerIn(st, a.id).life, 37);
  assert.equal(st.recent.length, 1, 'the life change is part of the commander damage entry');
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40);
  assert.deepEqual(st.recent, []);

  await call(gm, 'admin:settings', { cmdAffectsLife: false });
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 3);
  assert.equal(playerIn(st, a.id).life, 40);
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40, 'switched off: life stays');

  // Damage dealt while the rule was off does not give life back after it was switched on.
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  await nextState(gm, (st) => VL.cmdValue(playerIn(st, a.id), b.id) === 1);
  await call(gm, 'admin:settings', { cmdAffectsLife: true });
  await nextState(gm, (st) => st.settings.cmdAffectsLife);
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40, 'life follows what the damage did');
});

test('undo: not after 10 seconds', () => {
  // In this process, with its own empty state and a clock the test sets.
  const os = require('os');
  const path = require('path');
  process.env.STATE_FILE = path.join(require('fs').mkdtempSync(path.join(os.tmpdir(), 'vibelife-recent-')), 'state.json');
  const { store } = require('../server/state');
  const game = require('../server/game');
  const recent = require('../server/recent');
  let now = 1_000_000;
  recent.now = () => now;
  store.state.phase = 'running';
  store.state.players.push({ id: 'a', life: 40, cmd: {}, poison: 0, tax: [0, 0], counters: [] });
  const a = store.state.players[0];
  game.addLife(a, -1, 'a');
  now += 3000;
  game.addLife(a, -1, 'a');
  assert.equal(store.state.recent.length, 1, 'still within 3 seconds of the last tap');
  now += 3001;
  game.addLife(a, -1, 'a');
  assert.equal(store.state.recent.length, 2, 'a pause over 3 seconds starts a new entry');
  now += 10000;
  assert.equal(recent.undo('a'), true, 'exactly 10 seconds: still accepted');
  assert.equal(a.life, 38);
  now += 1;
  assert.equal(recent.undo('a'), false, 'older than 10 seconds');
  assert.equal(a.life, 38);
});

test('reconnect with the token; online flag follows the connection', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 1);
  a.socket.close();
  await nextState(gm, (st) => playerIn(st, a.id) && !playerIn(st, a.id).connected);
  const again = await srv.connect();
  assert.deepEqual(await call(again, 'player:hello', { token: a.token }), { ok: true, id: a.id });
  await nextState(gm, (st) => playerIn(st, a.id).connected);
  assert.deepEqual(await call(again, 'player:hello', { token: 'wrong' }), { ok: false });
});

test('claim QR: new device takes the seat once, old device is logged out', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  const outsider = await srv.connect();
  assert.equal((await call(outsider, 'admin:claimCode', { id: a.id })).error, 'err.noAdmin');
  const r = await call(gm, 'admin:claimCode', { id: a.id });
  assert.ok(r.ok && r.svg.startsWith('<svg'));
  const code = new URL(r.url).searchParams.get('claim');
  const replaced = new Promise((res) => a.socket.once('replaced', res));
  const phone = await srv.connect();
  const c = await call(phone, 'player:claim', { code });
  assert.equal(c.id, a.id);
  assert.notEqual(c.token, a.token);
  await replaced;
  assert.deepEqual(await call(await srv.connect(), 'player:hello', { token: a.token }), { ok: false }, 'old token invalid');
  assert.equal((await call(await srv.connect(), 'player:claim', { code })).error, 'err.claimInvalid', 'single use');
  assert.deepEqual(await call(phone, 'player:life', { delta: -1 }), { ok: true });
});

test('game master: edit, set life, kick, back to lobby, reset all', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c] = await joinPlayers(srv, 3);
  assert.deepEqual(await call(gm, 'admin:edit', { id: a.id, name: 'Anna', color: 'lime' }), { ok: true });
  assert.equal((await call(gm, 'admin:edit', { id: a.id, color: COLORS[1] })).error, 'err.colorTaken');
  await call(gm, 'admin:start');
  await call(gm, 'admin:life', { id: a.id, value: 12 });
  await call(gm, 'admin:life', { id: b.id, delta: -7 });
  let st = await nextState(gm, (st) => playerIn(st, a.id).life === 12 && playerIn(st, b.id).life === 33);
  assert.equal(playerIn(st, a.id).name, 'Anna');
  assert.equal(playerIn(st, b.id).life, 33);
  assert.equal((await call(gm, 'admin:life', { id: a.id, value: 'x' })).error, 'err.valueInvalid');

  const kicked = new Promise((res) => c.socket.once('kicked', res));
  await call(gm, 'admin:kick', { id: c.id });
  await kicked;
  await call(gm, 'admin:toLobby');
  st = await nextState(gm, (st) => st.phase === 'lobby');
  assert.deepEqual(st.players.map((p) => p.life), [40, 40]);

  const out = new Promise((res) => a.socket.once('kicked', res));
  await call(gm, 'admin:resetAll');
  await out;
  assert.equal((await nextState(gm, (st) => st.players.length === 0)).players.length, 0);
});

test('Two-Headed Giant: team mates share one life total, one loss loses the team', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c, d] = await joinPlayers(srv, 4);
  for (const [p, team] of [[a, 1], [b, 1], [c, 2], [d, 2]]) await call(gm, 'admin:team', { id: p.id, team });
  await call(gm, 'admin:settings', { format: 'thg' });
  let st = await nextState(gm, (st) => st.settings.format === 'thg');
  assert.equal(st.settings.sharedLife, true);
  assert.equal(st.settings.startingLife, 30);
  await call(gm, 'admin:start');
  await call(a.socket, 'player:life', { delta: -5 });
  st = await nextState(gm, (st) => playerIn(st, a.id).life === 25);
  assert.equal(playerIn(st, b.id).life, 25, 'team mate loses the same life');
  assert.equal(playerIn(st, c.id).life, 30, 'other team unchanged');

  await call(c.socket, 'player:cmd', { fromId: a.id, delta: 1 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, c.id), a.id) === 1);
  assert.deepEqual([playerIn(st, c.id).life, playerIn(st, d.id).life], [29, 29], 'commander damage costs the team life');

  await call(gm, 'admin:life', { id: d.id, value: 12 });
  st = await nextState(gm, (st) => playerIn(st, d.id).life === 12);
  assert.equal(playerIn(st, c.id).life, 12, 'setting life sets the team');

  // 21 commander damage to one player: the whole team is out, the other team wins.
  await call(gm, 'admin:cmd', { id: c.id, fromId: a.id, delta: 20 });
  st = await nextState(gm, (st) => VL.cmdValue(playerIn(st, c.id), a.id) === 21);
  const { isDead, winner } = require('../public/common.js');
  assert.ok(isDead(playerIn(st, d.id), st), 'team mate is out too');
  assert.deepEqual(winner(st).players.map((p) => p.id).sort(), [a.id, b.id].sort());

  // Switching the mode by hand makes the preset custom; a normal preset turns it off.
  await call(gm, 'admin:settings', { sharedLife: false });
  st = await nextState(gm, (st) => st.settings.sharedLife === false);
  assert.equal(st.settings.format, 'custom');
  await call(gm, 'admin:settings', { format: 'thgcmd' });
  st = await nextState(gm, (st) => st.settings.format === 'thgcmd');
  assert.deepEqual([st.settings.sharedLife, st.settings.startingLife], [true, 60]);
  await call(gm, 'admin:settings', { format: 'commander' });
  st = await nextState(gm, (st) => st.settings.format === 'commander');
  assert.equal(st.settings.sharedLife, false);
});

test('settings: formats set the life total, a different total makes it custom', async () => {
  const gm = await admin(srv);
  await reset(gm);
  await call(gm, 'admin:settings', { format: 'life20' });
  let st = await nextState(gm, (st) => st.settings.format === 'life20');
  assert.equal(st.settings.startingLife, 20);
  await call(gm, 'admin:settings', { startingLife: 33 });
  st = await nextState(gm, (st) => st.settings.startingLife === 33);
  assert.equal(st.settings.format, 'custom');
  assert.equal((await call(gm, 'admin:settings', { format: 'standard' })).error, 'err.formatUnknown');
  assert.equal((await call(gm, 'admin:settings', { startingLife: 'abc' })).error, 'err.lifeInvalid');
  assert.equal((await call(gm, 'admin:settings', { language: 'xx' })).error, 'err.languageUnknown');
  st = gm.last.settings;
  assert.equal((await call(gm, 'admin:settings', { startingLife: 25, turnTimer: 60, language: 'de', publicUrl: 'a b' })).error, 'err.ownUrlInvalid');
  assert.equal((await call(gm, 'admin:settings', { language: 'de', format: 'commander', startingLife: 'abc' })).error, 'err.lifeInvalid');
  await call(gm, 'admin:settings', { autoStart: false }); // brings a new state
  const after = await nextState(gm, (x) => x.settings.autoStart === false);
  assert.deepEqual({ ...after.settings, autoStart: st.autoStart }, st, 'a refused message changes nothing');
  await call(gm, 'admin:settings', { autoStart: st.autoStart });
  assert.deepEqual(await call(gm, 'admin:settings', { language: 'de' }), { ok: true });
  await call(gm, 'admin:settings', { language: 'en' });
});

test('settings: the automatic draw of the starting player can be turned off', async () => {
  const gm = await admin(srv);
  await reset(gm);
  assert.equal(gm.last.settings.autoStart, true);
  await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  let st = await nextState(gm, (st) => st.phase === 'running');
  assert.ok(st.startPlayerId, 'drawn by default');

  await call(gm, 'admin:toLobby');
  await call(gm, 'admin:settings', { autoStart: false, turnTimer: 0 });
  await call(gm, 'admin:start');
  st = await nextState(gm, (st) => st.phase === 'running' && st.settings.autoStart === false);
  assert.equal(st.startPlayerId, null, 'no starting player');
  assert.equal(st.turn.status, 'off', 'turns wait for the draw');
  assert.equal((await call(gm, 'admin:turn', { action: 'fixOrder' })).error !== undefined, true);

  await call(gm, 'admin:rerollStart');
  st = await nextState(gm, (st) => !!st.startPlayerId);
  assert.notEqual(st.turn.status, 'off', 'turns begin after the draw');
  await reset(gm);
});

test('settings: players per phone is no longer a console setting', async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { seatsPerDevice: 3, animations: true });
  const st = await nextState(gm, (st) => st.settings.animations === true);
  assert.equal(st.settings.seatsPerDevice, undefined);
});

test('turns: seat everyone, confirm the order, end turns in order', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const ps = await joinPlayers(srv, 3);
  await call(gm, 'admin:settings', { turnTimer: 0 });
  await call(gm, 'admin:start');
  await call(gm, 'admin:table', { action: 'autofill' });
  assert.deepEqual(await call(gm, 'admin:turn', { action: 'fixOrder' }), { ok: true });
  let st = await nextState(gm, (st) => st.turn.status === 'confirm');
  assert.equal(st.turn.order[0], st.startPlayerId);
  const byId = Object.fromEntries(ps.map((p) => [p.id, p.socket]));
  for (const id of st.turn.order) assert.deepEqual(await call(byId[id], 'player:confirmOrder', { ok: true }), { ok: true });
  st = await nextState(gm, (st) => st.turn.status === 'running');
  const order = st.turn.order;
  assert.equal((await call(byId[order[1]], 'player:endTurn')).error, 'err.notYourTurn');
  assert.deepEqual(await call(byId[order[0]], 'player:endTurn'), { ok: true });
  await nextState(gm, (st) => st.turn.active === 1);
  assert.deepEqual(await call(byId[order[1]], 'player:endTurn'), { ok: true });
  assert.deepEqual(await call(byId[order[2]], 'player:endTurn'), { ok: true });
  st = await nextState(gm, (st) => st.turn.active === 0);
  assert.equal(st.turn.number, 2, 'a full round counts as one');
});

test('turns: the active player pauses the timer for the combat phase', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const ps = await joinPlayers(srv, 2);
  await call(gm, 'admin:settings', { turnTimer: 0 });
  await call(gm, 'admin:start');
  await call(gm, 'admin:table', { action: 'autofill' });
  await call(gm, 'admin:turn', { action: 'fixOrder' });
  let st = await nextState(gm, (st) => st.turn.status === 'confirm');
  const byId = Object.fromEntries(ps.map((p) => [p.id, p.socket]));
  for (const id of st.turn.order) await call(byId[id], 'player:confirmOrder', { ok: true });
  st = await nextState(gm, (st) => st.turn.status === 'running');
  const [first, second] = st.turn.order.map((id) => byId[id]);
  assert.equal((await call(first, 'player:combat', { on: true })).error, 'err.noTimer');

  await call(gm, 'admin:settings', { turnTimer: 120 });
  st = await nextState(gm, (st) => st.settings.turnTimer === 120);
  assert.equal((await call(second, 'player:combat', { on: true })).error, 'err.notYourTurn');
  assert.deepEqual(await call(first, 'player:combat', { on: true }), { ok: true });
  st = await nextState(gm, (st) => st.turn.combatAt > 0);
  const started = st.turn.startedAt;
  await new Promise((r) => setTimeout(r, 120));
  const pausedLeft = VL.turnLeft(st, Date.now());
  assert.equal(pausedLeft, VL.turnLeft(st, st.turn.combatAt), 'the clock stands still while paused');
  assert.deepEqual(await call(first, 'player:combat', { on: false }), { ok: true });
  st = await nextState(gm, (st) => st.turn.combatAt === 0);
  assert.ok(st.turn.startedAt - started >= 100, 'the paused time is added back');

  await call(gm, 'admin:turn', { action: 'combat' });
  st = await nextState(gm, (st) => st.turn.combatAt > 0);
  await call(first, 'player:endTurn');
  st = await nextState(gm, (st) => st.turn.active === 1);
  assert.equal(st.turn.combatAt, 0, 'a new turn starts without combat');
  await call(second, 'player:combat', { on: true });
  await nextState(gm, (st) => st.turn.combatAt > 0);
  await call(gm, 'admin:settings', { turnTimer: null });
  st = await nextState(gm, (st) => st.settings.turnTimer === null);
  assert.equal(st.turn.combatAt, 0, 'switching the timer off ends combat');
});

test('state: players go out with all their fields except the login token', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 1);
  const st = await nextState(gm, (st) => st.players.length === 1);
  assert.deepEqual(Object.keys(playerIn(st, a.id)).sort(),
    ['avatar', 'cmd', 'color', 'conceded', 'connected', 'counters', 'id', 'life', 'name', 'partner', 'poison', 'tax', 'team']);
});

test('restart: the saved session can be continued', async () => {
  const s1 = await startServer();
  const gm = await admin(s1);
  const [a] = await joinPlayers(s1, 2);
  await call(gm, 'admin:start');
  await call(a.socket, 'player:life', { delta: -5 });
  await nextState(gm, (st) => playerIn(st, a.id).life === 35);
  await s1.stop();

  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    assert.deepEqual(gm2.last.restore.players, ['P1', 'P2']);
    const phone = await s2.connect();
    assert.deepEqual(await call(phone, 'player:hello', { token: a.token }), { ok: false, pending: true });
    assert.deepEqual(await call(gm2, 'admin:restore', { restore: true }), { ok: true });
    const st = await nextState(gm2, (st) => !st.restore && st.players.length === 2);
    assert.equal(st.phase, 'running');
    assert.equal(playerIn(st, a.id).life, 35);
    assert.deepEqual(await call(phone, 'player:hello', { token: a.token }), { ok: true, id: a.id });
  } finally {
    await s2.stop();
  }
});

test('undo: a change to an own counter that was removed since is not undone', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:counterAdd', { name: 'Energy' }), { ok: true });
  let st = await nextState(gm, (st) => playerIn(st, a.id).counters.length === 1);
  const id = playerIn(st, a.id).counters[0].id;
  await call(a.socket, 'player:counter', { id, delta: 1 });
  await nextState(gm, (st) => st.recent.some((e) => e.ctrId === id));
  await call(a.socket, 'player:counterRemove', { id });
  st = await nextState(gm, (st) => playerIn(st, a.id).counters.length === 0);
  assert.ok(!st.recent.some((e) => e.ctrId === id), 'changes to the removed counter are dropped');
  assert.deepEqual(await call(a.socket, 'player:undo'), { error: 'err.nothingToUndo' });
});

test('dice: d6, d20 and coin results in range, unknown kind refused, one roll per 2 seconds', async () => {
  const s = await startServer();
  try {
    const gm = await admin(s);
    const [a, b, c] = await joinPlayers(s, 3);
    assert.equal((await nextState(gm, () => true)).roll, null);
    const seen = new Set();
    let lastId = 0;
    for (let i = 0; i < 100; i++) {
      assert.deepEqual(await call(gm, 'admin:roll', { kind: 'd20' }), { ok: true });
      const st = await nextState(gm, (st) => st.roll && st.roll.id > lastId);
      assert.equal(st.roll.kind, 'd20');
      assert.equal(st.roll.by, 'gm');
      assert.ok(Number.isInteger(st.roll.result) && st.roll.result >= 1 && st.roll.result <= 20);
      seen.add(st.roll.result);
      lastId = st.roll.id;
    }
    assert.ok(seen.size > 1, 'more than one distinct value');
    assert.deepEqual(await call(gm, 'admin:roll', { kind: 'd8' }), { error: 'err.notPossible' });

    // Players roll in the lobby; a second roll within 2 s is refused, another player is not affected.
    assert.deepEqual(await call(a.socket, 'player:roll', { kind: 'd6' }), { ok: true });
    let st = await nextState(gm, (st) => st.roll && st.roll.by === a.id);
    assert.equal(st.roll.kind, 'd6');
    assert.ok(st.roll.result >= 1 && st.roll.result <= 6);
    assert.equal(st.roll.name, playerIn(st, a.id).name, 'the roll keeps the name for when the player leaves');
    assert.ok(st.roll.id > lastId);
    assert.deepEqual(await call(a.socket, 'player:roll', { kind: 'coin' }), { error: 'err.tooFast' });
    assert.deepEqual(await call(b.socket, 'player:roll', { kind: 'coin' }), { ok: true });
    st = await nextState(gm, (st) => st.roll && st.roll.by === b.id);
    assert.ok(['heads', 'tails'].includes(st.roll.result));
    assert.deepEqual(await call(c.socket, 'player:roll', { kind: 'nope' }), { error: 'err.notPossible' });
    await new Promise((r) => setTimeout(r, 2100));
    assert.deepEqual(await call(a.socket, 'player:roll', { kind: 'coin' }), { ok: true });
  } finally {
    await s.stop();
  }
});

test('update: a session saved by another version is not restored, settings are kept', async () => {
  const s1 = await startServer();
  const gm = await admin(s1);
  await call(gm, 'admin:settings', { format: 'brawl' });
  await joinPlayers(s1, 2);
  await call(gm, 'admin:start');
  await s1.stop();
  const file = require('path').join(s1.dir, 'state.json');
  const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  assert.equal(saved.version, require('../package.json').version, 'the state records its version');
  saved.version = '0.0.1';
  delete saved.settings.directAttack; // a setting the old version did not have
  require('fs').writeFileSync(file, JSON.stringify(saved));

  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    const st = gm2.last;
    assert.equal(st.restore, null, 'no restore offered');
    assert.equal(st.players.length, 0);
    assert.equal(st.phase, 'lobby');
    assert.equal(st.settings.format, 'brawl', 'settings kept');
    assert.equal(st.settings.directAttack, false, 'a setting the old version did not have gets its default');
    assert.equal(st.version, require('../package.json').version);
    assert.match(s2.log(), /from version 0\.0\.1.*starting a new session/);
  } finally {
    await s2.stop();
  }
});

// ---------------------------------------------------------------- direct attack

// Running game with the mode on; returns the players.
async function attackGame(gm, n = 2) {
  await reset(gm);
  const ps = await joinPlayers(srv, n);
  await call(gm, 'admin:settings', { directAttack: true });
  await call(gm, 'admin:start');
  await nextState(gm, (st) => st.phase === 'running' && st.settings.directAttack);
  return ps;
}

test('attack: only with the mode on and while the game runs', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 3, cmd: 0, slot: 1 }), { error: 'err.notPossible' }, 'mode off');
  await call(gm, 'admin:settings', { directAttack: true });
  await call(gm, 'admin:toLobby');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 3, cmd: 0, slot: 1 }), { error: 'err.notPossible' }, 'lobby');
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 7, cmd: 3, slot: 1 }), { ok: true });
  const st = await nextState(gm, (st) => st.attacks.length === 1);
  const at = st.attacks[0];
  assert.match(at.id, /^[0-9a-f]{8}$/);
  assert.deepEqual({ from: at.from, to: at.to, dmg: at.dmg, cmd: at.cmd, slot: at.slot }, { from: a.id, to: b.id, dmg: 7, cmd: 3, slot: 1 });
  assert.equal(typeof at.at, 'number');
});

test('attack: validation', async () => {
  const gm = await admin(srv);
  const [a, b, c, d] = await attackGame(gm, 4);
  const bad = async (data) => assert.deepEqual(await call(a.socket, 'player:attack', { cmd: 0, slot: 1, ...data }), { error: 'err.notPossible' }, JSON.stringify(data));
  await bad({ to: a.id, dmg: 3 });
  await bad({ to: 'nobody', dmg: 3 });
  await bad({ to: b.id, dmg: 0 });
  await bad({ to: b.id, dmg: 100 });
  await bad({ to: b.id, dmg: 2.5 });
  await bad({ to: b.id, dmg: '3' });
  await bad({ to: b.id, dmg: 3, cmd: 4 });
  await bad({ to: b.id, dmg: 3, cmd: -1 });
  await bad({ to: b.id, dmg: 3, cmd: 1, slot: 2 });
  await bad({ to: b.id, dmg: 3, slot: 3 });
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 99, cmd: 99, slot: 1 }), { ok: true });
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 1, cmd: 0, slot: 1 }), { error: 'err.attackOpen' });
  assert.deepEqual(await call(b.socket, 'player:attack', { to: a.id, dmg: 1, cmd: 0, slot: 1 }), { ok: true }, 'the other direction is a different pair');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: c.id, dmg: 1, cmd: 0, slot: 1 }), { ok: true });
});

test('attack: block answers the rest, only the defender, applied once, undo reverts it together', async () => {
  const gm = await admin(srv);
  const [a, b, c] = await attackGame(gm, 3);
  await call(a.socket, 'player:attack', { to: b.id, dmg: 7, cmd: 3, slot: 1 });
  let st = await nextState(gm, (st) => st.attacks.length === 1);
  const id = st.attacks[0].id;
  assert.deepEqual(await call(a.socket, 'player:block', { id, block: 0, blockCmd: 0 }), { error: 'err.notPossible' }, 'attacker');
  assert.deepEqual(await call(c.socket, 'player:block', { id, block: 0, blockCmd: 0 }), { error: 'err.notPossible' }, 'third player');
  assert.deepEqual(await call(b.socket, 'player:block', { id, block: 5, blockCmd: 0 }), { error: 'err.notPossible' }, 'more than the normal part');
  assert.deepEqual(await call(b.socket, 'player:block', { id, block: 0, blockCmd: 4 }), { error: 'err.notPossible' }, 'more than the commander part');
  assert.deepEqual(await call(b.socket, 'player:block', { id, block: 1.5, blockCmd: 0 }), { error: 'err.notPossible' });
  assert.deepEqual(await call(b.socket, 'player:block', { id, block: 1, blockCmd: 1 }), { ok: true });
  assert.deepEqual(await call(b.socket, 'player:block', { id, block: 1, blockCmd: 1 }), { error: 'err.notPossible' }, 'double tap');
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 40 - 3 - 2, 'normal 3 plus commander 2 (life on)');
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id), 2);
  assert.equal(st.recent.length, 2);
  assert.equal(st.recent[0].group, st.recent[1].group);
  assert.deepEqual(st.recent.map((e) => e.by), [b.id, b.id]);

  // A later tap does not merge into the attack's entries.
  await call(b.socket, 'player:life', { delta: -1 });
  st = await nextState(gm, (st) => st.recent.length === 3);
  assert.deepEqual(st.recent.map((e) => e.delta), [-3, 2, -1], 'life entry of the attack kept apart from the tap');
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true }, 'the tap');
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true }, 'the whole attack');
  st = await nextState(gm, (st) => st.recent.length === 0);
  assert.equal(playerIn(st, b.id).life, 40);
  assert.equal(b.id in playerIn(st, b.id).cmd, false);
  assert.deepEqual(playerIn(st, b.id).cmd, {});
  assert.deepEqual(await call(b.socket, 'player:undo'), { error: 'err.nothingToUndo' });

  // Commander damage that does not take life; a full block removes the attack and records nothing.
  await call(gm, 'admin:settings', { cmdAffectsLife: false });
  await call(a.socket, 'player:attack', { to: b.id, dmg: 7, cmd: 3, slot: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 1);
  await call(b.socket, 'player:block', { id: st.attacks[0].id, block: 1, blockCmd: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 37);
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id), 2);
  await call(b.socket, 'player:undo');
  await call(a.socket, 'player:attack', { to: b.id, dmg: 7, cmd: 3, slot: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 1);
  assert.deepEqual(await call(b.socket, 'player:block', { id: st.attacks[0].id, block: 4, blockCmd: 3 }), { ok: true });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 40);
  assert.deepEqual(st.recent, []);
  assert.deepEqual(await call(b.socket, 'player:undo'), { error: 'err.nothingToUndo' });
});

test('attack: damage to the monarch makes the attacker the monarch; undo gives it back', async () => {
  const gm = await admin(srv);
  const [a, b, c] = await attackGame(gm, 3);
  const attack = async (from, to, dmg, cmd, block, blockCmd) => {
    await call(from.socket, 'player:attack', { to: to.id, dmg, cmd, slot: 1 });
    const st = await nextState(gm, (st) => st.attacks.length === 1);
    assert.deepEqual(await call(to.socket, 'player:block', { id: st.attacks[0].id, block, blockCmd }), { ok: true });
    return nextState(gm, (st) => st.attacks.length === 0);
  };
  await call(gm, 'admin:marker', { kind: 'monarch', id: b.id });
  let st = await attack(a, b, 3, 0, 3, 0);
  assert.equal(st.markers.monarch, b.id, 'everything blocked: no damage, the crown stays');
  st = await attack(c, a, 2, 0, 0, 0);
  assert.equal(st.markers.monarch, b.id, 'damage to someone else does not move it');
  st = await attack(a, b, 4, 2, 2, 0);
  assert.equal(st.markers.monarch, a.id, 'only commander damage got through: still damage');
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id), 2);

  // The defender's undo reverts the damage and gives the crown back.
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => st.markers.monarch === b.id);
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id), 0);

  // Unless the crown has moved on since: then undo only reverts the damage.
  st = await attack(a, b, 1, 0, 0, 0);
  assert.equal(st.markers.monarch, a.id);
  await call(gm, 'admin:marker', { kind: 'monarch', id: c.id });
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => playerIn(st, b.id).life === 40);
  assert.equal(st.markers.monarch, c.id);
});

test('attack: damage to the player with the initiative takes it; undo gives it back', async () => {
  const gm = await admin(srv);
  const [a, b, c] = await attackGame(gm, 3);
  const attack = async (from, to, dmg, cmd, block, blockCmd) => {
    await call(from.socket, 'player:attack', { to: to.id, dmg, cmd, slot: 1 });
    const st = await nextState(gm, (st) => st.attacks.length === 1);
    assert.deepEqual(await call(to.socket, 'player:block', { id: st.attacks[0].id, block, blockCmd }), { ok: true });
    return nextState(gm, (st) => st.attacks.length === 0);
  };
  await call(gm, 'admin:marker', { kind: 'initiative', id: b.id });
  await call(gm, 'admin:marker', { kind: 'monarch', id: b.id });
  let st = await attack(a, b, 2, 0, 2, 0);
  assert.equal(st.markers.initiative, b.id, 'everything blocked: it stays');
  st = await attack(a, b, 3, 1, 1, 0);
  assert.deepEqual(st.markers, { monarch: a.id, initiative: a.id }, 'both markers go to the attacker');

  // Undo gives back both.
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => st.markers.initiative === b.id);
  assert.equal(st.markers.monarch, b.id);

  // Only what has not moved on since comes back.
  st = await attack(a, b, 1, 0, 0, 0);
  await call(gm, 'admin:marker', { kind: 'initiative', id: c.id });
  assert.deepEqual(await call(b.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => st.markers.monarch === b.id);
  assert.equal(st.markers.initiative, c.id);
});

test('attack: second commander counts for the attacker\'s slot 2', async () => {
  const gm = await admin(srv);
  const [a, b] = await attackGame(gm, 2);
  await call(a.socket, 'player:partner', { on: true });
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 4, cmd: 4, slot: 2 }), { ok: true });
  let st = await nextState(gm, (st) => st.attacks.length === 1);
  await call(b.socket, 'player:block', { id: st.attacks[0].id, block: 0, blockCmd: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id, 2), 3);
  assert.equal(playerIn(st, b.id).life, 37);
});

test('attack: withdraw by the attacker only; the console confirms or withdraws', async () => {
  const gm = await admin(srv);
  const [a, b] = await attackGame(gm, 2);
  await call(a.socket, 'player:attack', { to: b.id, dmg: 2, cmd: 0, slot: 1 });
  let st = await nextState(gm, (st) => st.attacks.length === 1);
  const id = st.attacks[0].id;
  assert.deepEqual(await call(b.socket, 'player:attackWithdraw', { id }), { error: 'err.notPossible' });
  assert.deepEqual(await call(a.socket, 'player:attackWithdraw', { id }), { ok: true });
  assert.deepEqual(await call(a.socket, 'player:attackWithdraw', { id }), { error: 'err.notPossible' });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 40);

  await call(a.socket, 'player:attack', { to: b.id, dmg: 6, cmd: 2, slot: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 1);
  assert.deepEqual(await call(gm, 'admin:attackConfirm', { id: st.attacks[0].id }), { ok: true });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 40 - 6 - 0, 'full damage; commander damage takes its life once');
  assert.equal(VL.cmdValue(playerIn(st, b.id), a.id), 2);
  assert.deepEqual(st.recent.map((e) => e.by), ['gm', 'gm']);
  assert.deepEqual(await call(b.socket, 'player:undo'), { error: 'err.nothingToUndo' }, 'the console\'s answer is not the player\'s');
  assert.deepEqual(await call(gm, 'admin:attackConfirm', { id: 'deadbeef' }), { error: 'err.notPossible' });

  await call(a.socket, 'player:attack', { to: b.id, dmg: 2, cmd: 0, slot: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 1);
  assert.deepEqual(await call(gm, 'admin:attackWithdraw', { id: st.attacks[0].id }), { ok: true });
  assert.deepEqual(await call(gm, 'admin:attackWithdraw', { id: st.attacks[0].id }), { error: 'err.notPossible' });
  await nextState(gm, (st) => st.attacks.length === 0);
});

test('attack: the defender asks to cancel, only the attacker can accept or decline', async () => {
  const gm = await admin(srv);
  const [a, b, c] = await attackGame(gm, 3);
  await call(a.socket, 'player:attack', { to: b.id, dmg: 4, cmd: 0, slot: 1 });
  let st = await nextState(gm, (st) => st.attacks.length === 1);
  const id = st.attacks[0].id;
  assert.equal(st.attacks[0].cancel, false);
  assert.deepEqual(await call(a.socket, 'player:attackCancel', { id }), { error: 'err.notPossible' }, 'not the attacker');
  assert.deepEqual(await call(c.socket, 'player:attackCancel', { id }), { error: 'err.notPossible' }, 'not a bystander');
  assert.deepEqual(await call(b.socket, 'player:attackCancel', { id }), { ok: true });
  st = await nextState(gm, (st) => st.attacks[0] && st.attacks[0].cancel === true);
  assert.deepEqual(await call(b.socket, 'player:attackCancel', { id }), { error: 'err.notPossible' }, 'asked already');
  assert.deepEqual(await call(b.socket, 'player:attackKeep', { id }), { error: 'err.notPossible' }, 'the defender cannot decline');
  assert.deepEqual(await call(a.socket, 'player:attackKeep', { id }), { ok: true }, 'the attacker declines');
  st = await nextState(gm, (st) => st.attacks[0] && st.attacks[0].cancel === false);
  assert.deepEqual(await call(a.socket, 'player:attackKeep', { id }), { error: 'err.notPossible' }, 'nothing to decline');
  // Asked again: the attacker accepts by withdrawing; nothing happens to life.
  assert.deepEqual(await call(b.socket, 'player:attackCancel', { id }), { ok: true });
  await nextState(gm, (st) => st.attacks[0] && st.attacks[0].cancel === true);
  assert.deepEqual(await call(a.socket, 'player:attackWithdraw', { id }), { ok: true });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 40);
  // While asking, the defender can still answer with a block.
  await call(a.socket, 'player:attack', { to: b.id, dmg: 3, cmd: 0, slot: 1 });
  st = await nextState(gm, (st) => st.attacks.length === 1);
  await call(b.socket, 'player:attackCancel', { id: st.attacks[0].id });
  await nextState(gm, (st) => st.attacks[0] && st.attacks[0].cancel === true);
  assert.deepEqual(await call(b.socket, 'player:block', { id: st.attacks[0].id, block: 1, blockCmd: 0 }), { ok: true });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.equal(playerIn(st, b.id).life, 38);
});

test('attack: dropped when a player leaves, on lobby, new game, mode off and one commander again', async () => {
  const gm = await admin(srv);
  let [a, b, c] = await attackGame(gm, 3);
  const open = async (from, to, extra = {}) => {
    assert.deepEqual(await call(from.socket, 'player:attack', { to: to.id, dmg: 2, cmd: 0, slot: 1, ...extra }), { ok: true });
  };
  await open(a, b); await open(b, c); await open(c, a);
  await call(gm, 'admin:kick', { id: b.id });
  let st = await nextState(gm, (st) => st.players.length === 2);
  assert.deepEqual(st.attacks.map((x) => [x.from, x.to]), [[c.id, a.id]], 'attacker or defender removed');
  assert.deepEqual(await call(a.socket, 'player:block', { id: st.attacks[0].id, block: 2, blockCmd: 0 }), { ok: true });

  await open(a, c);
  await call(gm, 'admin:toLobby');
  st = await nextState(gm, (st) => st.phase === 'lobby');
  assert.deepEqual(st.attacks, []);

  await call(gm, 'admin:start');
  await open(a, c);
  const round = (await nextState(gm, (st) => st.attacks.length === 1)).round;
  await call(gm, 'admin:restart');
  st = await nextState(gm, (st) => st.round > round);
  assert.deepEqual(st.attacks, [], 'new game');

  await open(a, c);
  await call(gm, 'admin:settings', { directAttack: false });
  st = await nextState(gm, (st) => !st.settings.directAttack);
  assert.deepEqual(st.attacks, [], 'mode off');
  await call(gm, 'admin:settings', { directAttack: true });

  await call(a.socket, 'player:partner', { on: true });
  await open(a, c, { slot: 2, cmd: 1 });
  await open(c, a);
  await call(a.socket, 'player:partner', { on: false });
  st = await nextState(gm, (st) => !st.players.find((p) => p.id === a.id).partner);
  assert.deepEqual(st.attacks.map((x) => [x.from, x.to, x.slot]), [[c.id, a.id, 1]], 'only slot 2 attacks of that player');

  await call(gm, 'admin:resetAll');
  st = await nextState(gm, (st) => st.players.length === 0);
  assert.deepEqual(st.attacks, []);
});

test('attack: eliminated players and a finished game take no part', async () => {
  const gm = await admin(srv);
  const [a, b, c] = await attackGame(gm, 3);
  const send = (from, to) => call(from.socket, 'player:attack', { to: to.id, dmg: 2, cmd: 0, slot: 1 });
  await call(gm, 'admin:life', { id: b.id, value: 1 });
  assert.deepEqual(await send(a, b), { ok: true });
  assert.deepEqual(await send(b, c), { ok: true });
  assert.deepEqual(await send(c, a), { ok: true });
  await nextState(gm, (st) => st.attacks.length === 3);
  // Another change brings the defender to 0: every attack by or on them is gone.
  await call(gm, 'admin:life', { id: b.id, delta: -1 });
  let st = await nextState(gm, (st) => st.players.find((p) => p.id === b.id).life === 0);
  assert.deepEqual(st.attacks.map((x) => [x.from, x.to]), [[c.id, a.id]]);
  assert.deepEqual(await send(a, b), { error: 'err.notPossible' }, 'attack on an eliminated player');
  assert.deepEqual(await send(b, a), { error: 'err.notPossible' }, 'attack by an eliminated player');
  // Answering the last attack ends the game: a winner, no attacks.
  await call(gm, 'admin:life', { id: a.id, value: 2 });
  assert.deepEqual(await call(a.socket, 'player:block', { id: st.attacks[0].id, block: 0, blockCmd: 0 }), { ok: true });
  assert.deepEqual(await send(c, a), { error: 'err.notPossible' }, 'the game has a winner');
  st = await nextState(gm, (st) => st.players.find((p) => p.id === a.id).life === 0);
  assert.deepEqual(st.attacks, []);
  assert.deepEqual(await send(a, c), { error: 'err.notPossible' });
});

test('attack: Two-Headed Giant: team mates cannot be attacked, shared life drops once', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c, d] = await joinPlayers(srv, 4);
  for (const [p, team] of [[a, 1], [b, 1], [c, 2], [d, 2]]) await call(gm, 'admin:team', { id: p.id, team });
  await call(gm, 'admin:settings', { format: 'thg', directAttack: true });
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: b.id, dmg: 2, cmd: 0, slot: 1 }), { error: 'err.notPossible' });
  assert.deepEqual(await call(a.socket, 'player:attack', { to: c.id, dmg: 5, cmd: 2, slot: 1 }), { ok: true });
  let st = await nextState(gm, (st) => st.attacks.length === 1);
  await call(c.socket, 'player:block', { id: st.attacks[0].id, block: 1, blockCmd: 0 });
  st = await nextState(gm, (st) => st.attacks.length === 0);
  assert.deepEqual([playerIn(st, c.id).life, playerIn(st, d.id).life], [30 - 2 - 2, 30 - 2 - 2], 'once per team: normal 2, commander 2');
  assert.equal(playerIn(st, a.id).life, 30);
  await call(c.socket, 'player:undo');
  st = await nextState(gm, (st) => st.recent.length === 0);
  assert.deepEqual([playerIn(st, c.id).life, playerIn(st, d.id).life], [30, 30]);

  // Opponents who become team mates lose their open attack.
  assert.deepEqual(await call(a.socket, 'player:attack', { to: c.id, dmg: 2, cmd: 0, slot: 1 }), { ok: true });
  await nextState(gm, (st) => st.attacks.length === 1);
  await call(gm, 'admin:team', { id: c.id, team: 1 });
  st = await nextState(gm, (st) => playerIn(st, c.id).team === 1);
  assert.deepEqual(st.attacks, [], 'team change prunes');
  assert.deepEqual(await call(a.socket, 'player:attack', { to: c.id, dmg: 1, cmd: 0, slot: 1 }), { error: 'err.notPossible' });

  // Turning shared life on makes players of one team team mates.
  await call(gm, 'admin:settings', { sharedLife: false });
  await nextState(gm, (st) => !st.settings.sharedLife);
  assert.deepEqual(await call(a.socket, 'player:attack', { to: c.id, dmg: 2, cmd: 0, slot: 1 }), { ok: true });
  await nextState(gm, (st) => st.attacks.length === 1);
  await call(gm, 'admin:settings', { sharedLife: true });
  st = await nextState(gm, (st) => st.settings.sharedLife);
  assert.deepEqual(st.attacks, [], 'sharedLife on prunes');
});

test('restore: open attacks are saved and restored', async () => {
  const s1 = await startServer();
  const gm = await admin(s1);
  const [a, b] = await joinPlayers(s1, 2);
  await call(gm, 'admin:settings', { directAttack: true });
  await call(gm, 'admin:start');
  await call(a.socket, 'player:attack', { to: b.id, dmg: 3, cmd: 0, slot: 1 });
  await nextState(gm, (st) => st.attacks.length === 1);
  await s1.stop();
  const file = require('path').join(s1.dir, 'state.json');
  const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  assert.equal(saved.attacks.length, 1, 'open attacks are saved');
  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    await call(gm2, 'admin:restore', { restore: true });
    const st = await nextState(gm2, (st) => !st.restore && st.players.length === 2);
    assert.equal(st.attacks.length, 1, 'restored with the open attack');
  } finally { await s2.stop(); }

});

// ---------------------------------------------------------------- each opponent loses life, conceding

test('drain: each opponent loses life, the gain is none, once or the sum; undo takes back everything', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c, d] = await joinPlayers(srv, 4);
  assert.deepEqual(await call(a.socket, 'player:drain', { n: 1, gain: 'none' }), { error: 'err.notPossible' }, 'not in the lobby');
  await call(gm, 'admin:start');
  const lives = (st) => [a, b, c, d].map((x) => playerIn(st, x.id).life);
  const drain = async (n, gain, want) => {
    assert.deepEqual(await call(a.socket, 'player:drain', { n, gain }), { ok: true });
    assert.deepEqual(lives(await nextState(gm, (st) => String(lives(st)) === String(want))), want);
  };
  const undo = async (want) => {
    assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
    await nextState(gm, (st) => String(lives(st)) === String(want));
  };
  await drain(2, 'none', [40, 38, 38, 38]);
  assert.deepEqual(await call(b.socket, 'player:undo'), { error: 'err.nothingToUndo' }, 'only the one who did it can undo it');
  await undo([40, 40, 40, 40]);
  await drain(2, 'once', [42, 38, 38, 38]);
  await undo([40, 40, 40, 40]);
  await drain(3, 'sum', [49, 37, 37, 37]);
  await undo([40, 40, 40, 40]);
  for (const bad of [{ n: 0, gain: 'none' }, { n: 100, gain: 'none' }, { n: 1.5, gain: 'none' }, { n: '2', gain: 'none' }, { n: 2, gain: 'all' }, { n: 2 }]) {
    assert.deepEqual(await call(a.socket, 'player:drain', bad), { error: 'err.notPossible' }, JSON.stringify(bad));
  }
  // A player who is out neither loses life nor counts for the sum, and cannot drain.
  await call(gm, 'admin:life', { id: d.id, value: 0 });
  await drain(1, 'sum', [42, 39, 39, 0]);
  assert.deepEqual(await call(d.socket, 'player:drain', { n: 1, gain: 'none' }), { error: 'err.notPossible' });
});

test('drain: team mates are no opponents; a team with shared life loses for each of its players', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c, d] = await joinPlayers(srv, 4);
  for (const [p, team] of [[a, 1], [b, 1], [c, 2], [d, 2]]) await call(gm, 'admin:team', { id: p.id, team });
  await call(gm, 'admin:settings', { sharedLife: false });
  await call(gm, 'admin:start');
  const lives = (st) => [a, b, c, d].map((x) => playerIn(st, x.id).life);
  const start = lives(await nextState(gm, (st) => st.phase === 'running'))[0];
  await call(a.socket, 'player:drain', { n: 2, gain: 'none' });
  await nextState(gm, (st) => String(lives(st)) === String([start, start, start - 2, start - 2]));
  await call(a.socket, 'player:undo');
  await call(gm, 'admin:settings', { sharedLife: true });
  await call(a.socket, 'player:drain', { n: 2, gain: 'sum' });
  await nextState(gm, (st) => String(lives(st)) === String([start + 4, start + 4, start - 4, start - 4]));
  await call(a.socket, 'player:undo');
  await nextState(gm, (st) => String(lives(st)) === String([start, start, start, start]));
  await call(gm, 'admin:settings', { sharedLife: false });
});

test('concede: out of the game but still shown, can be taken back, cleared by a new game', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b, c] = await joinPlayers(srv, 3);
  assert.deepEqual(await call(a.socket, 'player:concede', { on: true }), { error: 'err.notPossible' }, 'not in the lobby');
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:concede', { on: true }), { ok: true });
  let st = await nextState(gm, (st) => playerIn(st, a.id).conceded);
  assert.equal(playerIn(st, a.id).life, 40, 'life stays');
  assert.equal(VL.isDead(playerIn(st, a.id), st), true);
  assert.equal(VL.winner(st), null);
  assert.deepEqual(await call(a.socket, 'player:concede', { on: false }), { ok: true });
  st = await nextState(gm, (st) => !playerIn(st, a.id).conceded);
  assert.equal(VL.isDead(playerIn(st, a.id), st), false);
  // The console can do it for an absent phone; the last one left wins.
  assert.deepEqual(await call(gm, 'admin:concede', { id: a.id, on: true }), { ok: true });
  assert.deepEqual(await call(gm, 'admin:concede', { id: 'nobody', on: true }), { error: 'err.playerNotFound' });
  await call(b.socket, 'player:concede', { on: true });
  st = await nextState(gm, (st) => playerIn(st, b.id).conceded);
  assert.equal(VL.winner(st).players[0].id, c.id);
  assert.deepEqual(await call(c.socket, 'player:concede', { on: true }), { error: 'err.notPossible' }, 'the game is decided');
  await call(gm, 'admin:restart');
  st = await nextState(gm, (st) => st.players.every((p) => !p.conceded));
  assert.equal(st.phase, 'running');
});

test('concede: the turn and the markers go to the next player', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const players = await joinPlayers(srv, 3);
  await call(gm, 'admin:settings', { turnTimer: 0 });
  await call(gm, 'admin:table', { action: 'autofill' });
  await call(gm, 'admin:start');
  await call(gm, 'admin:turn', { action: 'skipConfirm' });
  let st = await nextState(gm, (st) => st.turn.status === 'running');
  const [first, second] = st.turn.order;
  await call(gm, 'admin:marker', { kind: 'monarch', id: first });
  await call(players.find((p) => p.id === first).socket, 'player:concede', { on: true });
  st = await nextState(gm, (st) => playerIn(st, first).conceded);
  assert.equal(st.turn.order[st.turn.active], second);
  assert.deepEqual(st.markers, { monarch: second, initiative: null });
  // Without turns nobody knows who is next: the marker becomes free.
  await call(gm, 'admin:settings', { turnTimer: null });
  await call(gm, 'admin:restart');
  await call(gm, 'admin:marker', { kind: 'initiative', id: second });
  await call(players.find((p) => p.id === second).socket, 'player:concede', { on: true });
  st = await nextState(gm, (st) => playerIn(st, second).conceded);
  assert.equal(st.markers.initiative, null);
});

// The recap in process, with its own clock and state.
function recapGame(names, settings = {}) {
  process.env.STATE_FILE ||= require('path').join(require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'vibelife-recap-')), 'state.json');
  const { store, newPlayer, newSession } = require('../server/state');
  const game = require('../server/game');
  const recap = require('../server/recap');
  const recent = require('../server/recent');
  const old = { state: store.state, recap: recap.now, recent: recent.now };
  let now = 1000000;
  recap.now = recent.now = () => now;
  store.state = newSession(store.state);
  Object.assign(store.state.settings, { sharedLife: false, cmdAffectsLife: true, directAttack: true, startingLife: 40, ...settings });
  store.state.players = names.map((name, i) => newPlayer({ name, color: COLORS[i], avatar: AVATARS.ids[i], life: 40 }));
  game.startGame();
  const step = (ms, fn) => { now += ms; if (fn) fn(); game.pruneAttacks(); recap.track(); };
  const restore = () => { store.state = old.state; recap.now = old.recap; recent.now = old.recent; };
  return { store, game, recap, recent, step, restore, players: store.state.players };
}

test('recap: course of the game, who went out how, biggest hit; only once the game is won', () => {
  const g = recapGame(['A', 'B', 'C', 'D']);
  try {
    const [a, b, c, d] = g.players;
    g.step(60000, () => g.game.addLife(b, -5, b.id));
    g.step(1000, () => g.game.addLife(b, -1, b.id)); // same tap series: one point, one hit
    assert.equal(g.recap.summary(), null, 'nothing while the game runs');
    g.step(60000, () => { assert.equal(g.game.attack(a.id, b.id, 34, 0, 1), null); g.game.answerAttack(g.store.state.attacks[0].id, 0, 0, b.id); });
    g.step(60000, () => g.game.changeCmd(c, a.id, 21, 1, c.id));
    g.step(60000, () => g.game.concede(d, true));
    const r = g.recap.summary();
    assert.equal(r.ms, 241000);
    assert.deepEqual(r.points.map((x) => [x.t, x.life[b.id], x.life[c.id]]), [[0, 40, 40], [60000, 34, 40], [121000, 0, 40], [181000, 0, 19]]);
    assert.deepEqual(r.outs, [
      { pid: b.id, how: 'life', by: a.id, t: 121000 },
      { pid: c.id, how: 'cmd', by: a.id, t: 181000 },
      { pid: d.id, how: 'concede', by: null, t: 241000 },
    ]);
    assert.deepEqual(r.hit, { pid: b.id, by: a.id, n: 34 });
    // Taking the last step back reopens the game; the next end counts.
    g.step(60000, () => g.game.concede(d, false));
    assert.equal(g.recap.summary(), null);
    g.step(60000, () => g.game.concede(d, true));
    assert.equal(g.recap.summary().ms, 361000);
    g.game.startGame();
    assert.equal(g.recap.summary(), null, 'a new game starts over');
    assert.equal(g.store.state.history.points.length, 1);
  } finally { g.restore(); }
});

test('recap: undone changes and corrections by the game master are no hits; time the server was off does not count', () => {
  const g = recapGame(['A', 'B']);
  try {
    const [a, b] = g.players;
    g.step(5000, () => g.game.drain(a, 30, 'none'));
    g.step(1000, () => assert.equal(g.recent.undo(a.id), true));
    g.step(5000, () => g.game.addLife(b, -20, 'gm'));
    g.step(5000, () => g.game.drain(a, 2, 'none'));
    g.step(3600000, () => g.recap.resume(1016000)); // saved 16 s into the game, back an hour later
    g.step(4000, () => g.game.addLife(b, -18, 'gm'));
    const r = g.recap.summary();
    assert.deepEqual(r.hit, { pid: b.id, by: a.id, n: 2 });
    assert.equal(r.ms, 20000);
    assert.deepEqual(r.outs.map((o) => [o.how, o.by]), [['life', null]]);
  } finally { g.restore(); }
});

test('recap: a shared team life falls together; the pages get a limited number of points', () => {
  const g = recapGame(['A', 'B', 'C', 'D'], { sharedLife: true });
  try {
    const [a, b, c, d] = g.players;
    a.team = b.team = 1; c.team = d.team = 2;
    for (let i = 0; i < 400; i++) g.step(4000, () => g.game.addLife(a, i % 2 ? 1 : -1, a.id));
    g.step(4000, () => g.game.drain(a, 40, 'none'));
    const r = g.recap.summary();
    assert.ok(r.points.length <= 151);
    assert.equal(r.points[r.points.length - 1].life[c.id] <= 0, true, 'the last point is kept');
    assert.deepEqual(r.outs.map((o) => [o.pid, o.how, o.by]), [[c.id, 'life', a.id], [d.id, 'life', a.id]]);
  } finally { g.restore(); }
});

test('recap: sent to the pages after the win and gone with the next game', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.equal((await nextState(gm, (st) => st.phase === 'running')).recap, null);
  await call(b.socket, 'player:concede', { on: true });
  const st = await nextState(gm, (s) => s.recap);
  assert.deepEqual(st.recap.outs.map((o) => [o.pid, o.how]), [[b.id, 'concede']]);
  assert.equal(st.history, undefined);
  assert.equal(st.recap.points[0].life[a.id], 40);
  await call(gm, 'admin:restart');
  await nextState(gm, (s) => s.phase === 'running' && s.recap === null);
});
