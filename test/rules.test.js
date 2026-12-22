// Game rules and saving, in this process with an own state folder and clock (no server).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelife-rules-'));
const FILE = path.join(dir, 'state.json');
process.env.STATE_FILE = FILE;
const VL = require('../public/common.js');
const state = require('../server/state');
const game = require('../server/game');
const recent = require('../server/recent');
const { store, findPlayer } = state;

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A running game of n players p0, p1, … seated clockwise; teams = team number per player (shared life).
function setup(n, { teams, ...settings } = {}) {
  const st = store.state = state.freshState();
  Object.assign(st.settings, { sharedLife: !!teams, turnTimer: 60, ...settings });
  for (let i = 0; i < n; i++) {
    st.players.push({ ...state.newPlayer({ name: `P${i}`, color: String(i), avatar: String(i), life: 40 }), id: `p${i}`, team: teams ? teams[i] : null });
  }
  st.phase = 'running';
  st.startPlayerId = 'p0';
  state.syncSeats();
  VL.seatOrder(st.table).forEach((x, i) => { st.table.seats[x.index].pid = `p${i}`; });
  return st;
}
const running = (st) => { game.beginConfirm(st.startPlayerId); game.startTurns(); return st; };
const active = (st) => st.turn.order[st.turn.active];

test('turns: never start with or pass to an eliminated player', () => {
  let st = setup(4);
  findPlayer('p0').life = 0;
  running(st);
  assert.equal(active(st), 'p1');
  assert.equal(st.turn.number, 1);

  st = running(setup(4));
  findPlayer('p1').life = 0;
  game.removePlayer('p0');
  assert.equal(active(st), 'p2', 'the next one still in');
  assert.equal(st.turn.number, 1);

  st = running(setup(4));
  game.stepTurn(-1);
  assert.equal(active(st), 'p3');
  game.removePlayer('p3');
  assert.equal(active(st), 'p0');
  assert.equal(st.turn.number, 2, 'past the end of the order: next round');

  st = running(setup(3));
  game.stepTurn(1);
  game.removePlayer('p0');
  assert.equal(active(st), 'p1', 'someone else leaves: still the same turn');
});

test('concede: a team with shared life gives up turn and markers together', () => {
  const st = running(setup(6, { teams: [1, 2, 3, 1, 2, 3] }));
  st.markers.monarch = 'p0';
  assert.equal(game.concede(findPlayer('p3'), true), null);
  assert.equal(active(st), 'p1');
  assert.equal(st.markers.monarch, 'p1');
});

test('undo: a large group is taken back completely, however many changes came after it', () => {
  const st = setup(8);
  for (let i = 0; i < 6; i++) game.drain(findPlayer('p0'), 1, 'sum');
  for (let i = 0; i < 6; i++) assert.equal(recent.undo('p0'), true);
  assert.deepEqual(st.players.map((p) => p.life), Array(8).fill(40));
  assert.equal(recent.undo('p0'), false);
});

test('changes: old ones are dropped, a flood is limited to whole groups', () => {
  const st = setup(8);
  const clock = recent.now;
  let now = 1_000_000;
  recent.now = () => now;
  try {
    for (let i = 0; i < 200; i++) game.drain(findPlayer('p0'), 1, 'once');
    assert.ok(st.recent.length <= 400);
    const sizes = {};
    for (const e of st.recent) sizes[e.group] = (sizes[e.group] || 0) + 1;
    assert.ok(Object.values(sizes).every((n) => n === 8), 'no group is cut');
    now += 60_000;
    game.changePoison(findPlayer('p1'), 1, 'p1');
    assert.ok(st.recent.length <= 20);
  } finally {
    recent.now = clock;
  }
});

test('undo: false when nothing changes any more', () => {
  setup(2);
  const [a, b] = store.state.players;
  game.setPartner(b, true);
  game.changeCmd(a, 'p1', 3, 2, 'p0');
  game.setPartner(b, false);
  assert.equal(a.life, 40);
  assert.equal(recent.undo('p0'), false);
  assert.equal(a.life, 40);
});

test('seating: clearing the seats during the confirmation goes back to seating and keeps who starts', () => {
  const st = setup(4);
  st.startPlayerId = 'p2';
  game.beginConfirm('p2');
  const pids = st.table.seats.map((x) => x.pid);
  st.table.seats.forEach((x) => { x.pid = null; });
  game.seatingChanged();
  assert.equal(st.turn.status, 'seating');
  st.table.seats.forEach((x, i) => { x.pid = pids[i]; });
  game.beginConfirm(game.confirmFrom());
  assert.equal(st.turn.order[0], 'p2');

  // Mid-game the player on turn stays first.
  game.startTurns();
  game.stepTurn(1);
  game.beginConfirm(game.confirmFrom());
  st.table.seats[0].pid = null;
  game.seatingChanged();
  assert.equal(game.confirmFrom(), 'p3');
});

test('restore: the turn timer does not count the time the server was off', () => {
  const st = running(setup(2));
  const savedAt = Date.now() - 3600_000;
  st.turn.startedAt = savedAt - 30_000;
  st.turn.combatAt = savedAt - 10_000;
  game.resumeTurn(savedAt);
  assert.ok(Math.abs(Date.now() - st.turn.startedAt - 30_000) < 1000);
  assert.ok(Math.abs(Date.now() - st.turn.combatAt - 10_000) < 1000);
  st.turn.combatAt = 0;
  game.resumeTurn(savedAt);
  assert.equal(st.turn.combatAt, 0, 'not in combat');
});

test('saving: a stop while a save is being written keeps the latest state', async () => {
  const st = setup(2);
  st.round = 1;
  state.scheduleSave();
  // Stop at the moment the save starts writing.
  const real = fs.writeFile;
  const reached = new Promise((resolve) => {
    fs.writeFile = (...args) => { fs.writeFile = real; real(...args); resolve(); };
  });
  await reached;
  st.round = 2;
  state.flushSave();
  assert.equal(JSON.parse(fs.readFileSync(FILE, 'utf8')).round, 2);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(JSON.parse(fs.readFileSync(FILE, 'utf8')).round, 2, 'the older save does not come after it');
  assert.deepEqual(fs.readdirSync(dir), ['state.json'], 'no temporary files left');
  if (process.platform !== 'win32') assert.equal(fs.statSync(FILE).mode & 0o777, 0o600);
});

test('saving: a damaged file is kept and reported without its contents', () => {
  const { spawnSync } = require('child_process');
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelife-broken-'));
  const file = path.join(own, 'state.json');
  fs.writeFileSync(file, '{"token":"secret-token');
  try {
    const r = spawnSync(process.execPath, ['-e', "console.log(require('./server/state').store.state.phase)"], {
      cwd: path.join(__dirname, '..'), env: { ...process.env, STATE_FILE: file }, encoding: 'utf8',
    });
    assert.equal(r.stdout.trim(), 'lobby');
    assert.match(r.stderr, /could not be read \(damaged\)/);
    assert.ok(!r.stderr.includes('secret'));
    assert.equal(fs.readFileSync(`${file}.broken`, 'utf8'), '{"token":"secret-token');
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
});
