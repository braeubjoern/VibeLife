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
  await call(gm, 'admin:settings', { format: 'commander', cmdAffectsLife: true, autoStart: true, turnTimer: null });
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
  let st = await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 3);
  assert.equal(playerIn(st, a.id).life, 37);
  assert.equal(playerIn(st, a.id).cmd[a.id], undefined);
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: -1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 2);
  assert.equal(playerIn(st, a.id).life, 38, 'counting down gives life back');
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: -1 });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40, 'not below 0');

  await call(gm, 'admin:cmd', { id: a.id, fromId: b.id, delta: 21 });
  st = await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 21);
  const { isDead, winner } = require('../public/common.js');
  assert.ok(isDead(playerIn(st, a.id), st));
  assert.equal(winner(st).players[0].id, b.id);

  await call(gm, 'admin:settings', { cmdAffectsLife: false });
  await call(gm, 'admin:cmd', { id: b.id, fromId: a.id, delta: 4 });
  st = await nextState(gm, (st) => playerIn(st, b.id).cmd[a.id] === 4);
  assert.equal(playerIn(st, b.id).life, 40, 'switched off: life stays');
});

test('two commanders: second slot only with partner, switching off returns its damage', async () => {
  const gm = await admin(srv);
  await reset(gm);
  const [a, b] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  let st = await nextState(gm, (st) => st.phase === 'running');
  assert.equal(playerIn(st, a.id).cmd[`${b.id}:2`], undefined, 'no second commander yet');
  await call(b.socket, 'player:partner', { on: true });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1, slot: 2 });
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).cmd[`${b.id}:2`] === 2 && playerIn(st, a.id).cmd[b.id] === 1);
  assert.equal(playerIn(st, a.id).life, 37);
  await call(b.socket, 'player:partner', { on: false });
  st = await nextState(gm, (st) => !playerIn(st, b.id).partner);
  assert.equal(playerIn(st, a.id).cmd[`${b.id}:2`], undefined);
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
  // At most 20 entries, alternating actors so nothing merges.
  for (let i = 0; i < 12; i++) {
    await call(gm, 'admin:poison', { id: b.id, delta: 1 });
    await call(b.socket, 'player:poison', { delta: 1 });
  }
  st = await nextState(gm, (st) => playerIn(st, b.id).poison === 24);
  assert.equal(st.recent.length, 20);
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
  let st = await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 3);
  assert.equal(playerIn(st, a.id).life, 37);
  assert.equal(st.recent.length, 1, 'the life change is part of the commander damage entry');
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40);
  assert.deepEqual(st.recent, []);

  await call(gm, 'admin:settings', { cmdAffectsLife: false });
  for (let i = 0; i < 3; i++) await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  st = await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 3);
  assert.equal(playerIn(st, a.id).life, 40);
  assert.deepEqual(await call(a.socket, 'player:undo'), { ok: true });
  st = await nextState(gm, (st) => !(b.id in playerIn(st, a.id).cmd));
  assert.equal(playerIn(st, a.id).life, 40, 'switched off: life stays');

  // Damage dealt while the rule was off does not give life back after it was switched on.
  await call(a.socket, 'player:cmd', { fromId: b.id, delta: 1 });
  await nextState(gm, (st) => playerIn(st, a.id).cmd[b.id] === 1);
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
  st = await nextState(gm, (st) => playerIn(st, c.id).cmd[a.id] === 1);
  assert.deepEqual([playerIn(st, c.id).life, playerIn(st, d.id).life], [29, 29], 'commander damage costs the team life');

  await call(gm, 'admin:life', { id: d.id, value: 12 });
  st = await nextState(gm, (st) => playerIn(st, d.id).life === 12);
  assert.equal(playerIn(st, c.id).life, 12, 'setting life sets the team');

  // 21 commander damage to one player: the whole team is out, the other team wins.
  await call(gm, 'admin:cmd', { id: c.id, fromId: a.id, delta: 20 });
  st = await nextState(gm, (st) => playerIn(st, c.id).cmd[a.id] === 21);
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

test('restart: a session saved before counters and recorded changes existed restores them empty', async () => {
  const s1 = await startServer();
  const gm = await admin(s1);
  const [a] = await joinPlayers(s1, 2);
  await call(gm, 'admin:start');
  await nextState(gm, (st) => st.phase === 'running');
  await s1.stop();
  const file = require('path').join(s1.dir, 'state.json');
  const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  for (const p of saved.players) { delete p.poison; delete p.tax; delete p.counters; }
  delete saved.recent;
  require('fs').writeFileSync(file, JSON.stringify(saved));

  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    await call(gm2, 'admin:restore', { restore: true });
    const st = await nextState(gm2, (st) => !st.restore && st.players.length === 2);
    const pa = playerIn(st, a.id);
    assert.equal(pa.poison, 0);
    assert.deepEqual(pa.tax, [0, 0]);
    assert.deepEqual(pa.counters, []);
    assert.deepEqual(st.recent, []);
  } finally {
    await s2.stop();
  }
});

test('restore: a session saved before markers, changes and rolls loads with defaults', async () => {
  const s1 = await startServer();
  const gm = await admin(s1);
  await joinPlayers(s1, 2);
  await call(gm, 'admin:start');
  await nextState(gm, (st) => st.phase === 'running');
  await s1.stop();
  const file = require('path').join(s1.dir, 'state.json');
  const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  delete saved.markers; delete saved.recent; delete saved.roll;
  require('fs').writeFileSync(file, JSON.stringify(saved));

  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    await call(gm2, 'admin:restore', { restore: true });
    const st = await nextState(gm2, (st) => !st.restore && st.players.length === 2);
    assert.deepEqual(st.markers, { monarch: null, initiative: null });
    assert.deepEqual(st.recent, []);
    assert.equal(st.roll, null);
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
  require('fs').writeFileSync(file, JSON.stringify(saved));

  const s2 = await startServer({ dir: s1.dir });
  try {
    const gm2 = await admin(s2);
    const st = gm2.last;
    assert.equal(st.restore, null, 'no restore offered');
    assert.equal(st.players.length, 0);
    assert.equal(st.phase, 'lobby');
    assert.equal(st.settings.format, 'brawl', 'settings kept');
    assert.equal(st.version, require('../package.json').version);
    assert.match(s2.log(), /from version 0\.0\.1.*starting a new session/);
  } finally {
    await s2.stop();
  }
});
