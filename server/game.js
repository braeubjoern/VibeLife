// Game rules on store.state: turns, life totals (Two-Headed Giant: a team shares one life total),
// commander damage, starting and leaving.
'use strict';

const crypto = require('crypto');
const VL = require('../public/common.js');
const { store, freshTurn, findPlayer, syncSeats } = require('./state');
const recent = require('./recent');
const recap = require('./recap');

// ---------------------------------------------------------------- turns

// After the start player is known: ask the players to confirm the order, or wait for the game master to seat everybody.
function initTurns() {
  const state = store.state;
  state.turn = freshTurn();
  if (state.phase !== 'running' || !VL.turnsOn(state)) return;
  if (!state.startPlayerId) return; // turns begin once the starting player is drawn
  if (VL.seatingComplete(state)) beginConfirm(state.startPlayerId);
  else state.turn.status = 'seating';
}

// Fix the order clockwise from startId and let the players confirm it, starting with startId.
function beginConfirm(startId) {
  const t = store.state.turn;
  t.order = VL.orderFrom(store.state, startId);
  t.status = 'confirm';
  t.confirmed = 0;
  t.active = 0;
  t.issue = null;
}

// A new turn (or a timer restart): the clock starts from now, outside the combat phase.
function restartClock(t) {
  t.startedAt = Date.now();
  t.combatAt = 0;
}

// Combat phase: the turn timer stands still (combatAt = when it was paused) until combat ends;
// then the paused time is added to the turn.
function setCombat(on) {
  const t = store.state.turn;
  const now = Date.now();
  if (on && !t.combatAt) t.combatAt = now;
  if (!on && t.combatAt) {
    t.startedAt += now - t.combatAt;
    t.combatAt = 0;
  }
}

function startTurns() {
  const t = store.state.turn;
  t.status = 'running';
  t.active = -1;
  stepTurn(1); // the first one in the order who is still in the game
  t.number = t.number || 1;
}

// Pass the turn to the next (or previous) player who is still in the game.
function stepTurn(dir) {
  const t = store.state.turn;
  const n = t.order.length;
  if (t.status !== 'running' || !n) return;
  let i = t.active;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    const p = findPlayer(t.order[i]);
    if (p && !VL.isDead(p, store.state)) break;
  }
  if (dir > 0 && i <= t.active) t.number += 1;
  if (dir < 0 && i >= t.active) t.number = Math.max(1, t.number - 1);
  t.active = i;
  restartClock(t);
}

// Who an order to confirm starts with: once turns have been played, whoever is on turn (play goes on
// with them), before that the starting player.
function confirmFrom() {
  const t = store.state.turn;
  return t.number > 0 && findPlayer(t.order[t.active]) ? t.order[t.active] : store.state.startPlayerId;
}

// The seating changed: an order that is being confirmed has to be confirmed again, once everybody has a seat.
function seatingChanged() {
  const t = store.state.turn;
  if (t.status !== 'confirm') return;
  if (VL.seatingComplete(store.state)) beginConfirm(confirmFrom());
  else t.status = 'seating'; // keeps the order: confirmFrom() still knows who was on turn
}

// A session saved at savedAt goes on: the time the server was off does not count for the turn timer.
function resumeTurn(savedAt) {
  const t = store.state.turn;
  const off = Math.max(0, Date.now() - savedAt);
  if (t.startedAt) t.startedAt += off;
  if (t.combatAt) t.combatAt += off;
}

// ---------------------------------------------------------------- life
// The players whose life changes together with p's: the whole team in Two-Headed Giant, else p alone.
function lifeGroup(p) {
  const state = store.state;
  if (!state.settings.sharedLife || !p.team) return [p];
  return state.players.filter((q) => q.team === p.team);
}
// Score changes with an actor `by` (a player id or 'gm') are recorded in state.recent; without one
// (undo, rules that follow from another change) they are not.
function addLife(p, delta, by, group, { drain, src } = {}) {
  for (const q of lifeGroup(p)) q.life += delta;
  if (by) recent.record({ pid: p.id, kind: 'life', delta, by, group, drain, src });
}
function setLife(p, value, by) {
  const delta = value - p.life;
  for (const q of lifeGroup(p)) q.life = value;
  if (by) recent.record({ pid: p.id, kind: 'life', delta, by });
}
// Team mates take the team's life total (lowest current value), e.g. after a team change.
function syncSharedLife() {
  if (!store.state.settings.sharedLife) return;
  for (const p of store.state.players) {
    const group = lifeGroup(p);
    const v = Math.min(...group.map((q) => q.life));
    for (const q of group) q.life = v;
  }
}

function resetScores() {
  const state = store.state;
  for (const p of state.players) {
    p.life = state.settings.startingLife;
    p.cmd = {};
    p.poison = 0;
    p.tax = [0, 0];
    p.conceded = false;
    for (const c of p.counters) c.value = 0; // own counters stay for the next game
  }
  recent.clear();
  recap.clear();
  clearAttacks();
}

// ---------------------------------------------------------------- poison, commander tax, own counters

const MAX_COUNTERS = 3;
const MAX_COUNTER_NAME = 16;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function changePoison(p, delta, by) {
  const before = p.poison;
  p.poison = clamp(before + delta, 0, 99);
  if (by) recent.record({ pid: p.id, kind: 'poison', delta: p.poison - before, by });
}

// Commander tax of the player's own commander (slot 2 only with two commanders). It never changes life.
function changeTax(p, slot, delta, by) {
  if (slot === 2 && !p.partner) return;
  const i = slot === 2 ? 1 : 0;
  const before = p.tax[i];
  p.tax[i] = clamp(before + delta, 0, 98);
  if (by) recent.record({ pid: p.id, kind: 'tax', delta: p.tax[i] - before, slot, by });
}

// Returns an error key, or null when the counter was added.
function addCounter(p, name) {
  if (typeof name !== 'string') return 'err.counterName';
  const n = name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!n || Array.from(n).length > MAX_COUNTER_NAME) return 'err.counterName';
  if (p.counters.length >= MAX_COUNTERS) return 'err.counterMax';
  p.counters.push({ id: crypto.randomBytes(4).toString('hex'), name: n, value: 0 });
  return null;
}

function changeCounter(p, counterId, delta, by) {
  const c = p.counters.find((x) => x.id === counterId);
  if (!c) return;
  const before = c.value;
  c.value = clamp(before + delta, 0, 999);
  if (by) recent.record({ pid: p.id, kind: 'ctr', delta: c.value - before, ctrId: c.id, by });
}

// Also drops the recorded changes to that counter: they can no longer be shown or undone.
function removeCounter(p, counterId) {
  p.counters = p.counters.filter((x) => x.id !== counterId);
  store.state.recent = store.state.recent.filter((e) => !(e.pid === p.id && e.ctrId === counterId));
}

// slot 2 = the opponent's second commander (only if that opponent plays two).
function changeCmd(target, fromId, delta, slot = 1, by, group) {
  const life = store.state.settings.cmdAffectsLife;
  const applied = applyCmd(target, fromId, delta, slot, life);
  if (by) recent.record({ pid: target.id, kind: 'cmd', delta: applied, from: fromId, slot, life, by, group });
}
// Changes the damage and, with life = true, life by the opposite amount. Returns the change applied.
function applyCmd(target, fromId, delta, slot, life) {
  const from = findPlayer(fromId);
  if (!from || fromId === target.id) return 0;
  if (slot === 2 && !from.partner) return 0;
  const vals = target.cmd[fromId] || [0, 0];
  const before = vals[slot - 1];
  const after = Math.max(0, Math.min(999, before + delta));
  if (after === before) return 0;
  vals[slot - 1] = after;
  if (vals[0] || vals[1]) target.cmd[fromId] = vals;
  else delete target.cmd[fromId]; // no damage left from this opponent
  if (life) addLife(target, -(after - before));
  return after - before;
}

// Undo of a recorded change (recent.undo): the opposite delta, without recording it. Clamping applies
// as usual, so a value someone else changed in between never goes past its limits. Commander damage
// gives life back only if the damage had taken life (entry.life), whatever the setting is now.
// Returns false if nothing changed: the player or the counter is gone, or the value was reset since.
function revert(e) {
  const p = findPlayer(e.pid);
  if (!p) return false;
  const values = () => JSON.stringify([p.life, p.cmd, p.poison, p.tax, p.counters]);
  const before = values();
  if (e.kind === 'life') addLife(p, -e.delta);
  else if (e.kind === 'poison') changePoison(p, -e.delta);
  else if (e.kind === 'tax') changeTax(p, e.slot, -e.delta);
  else if (e.kind === 'ctr') changeCounter(p, e.ctrId, -e.delta);
  else if (e.kind === 'cmd') applyCmd(p, e.from, -e.delta, e.slot, e.life);
  // The attacker took markers with this attack: back to the defender, unless they have moved on since.
  let changed = values() !== before;
  for (const [kind, to] of Object.entries(e.markers || {})) {
    if (store.state.markers[kind] === to) { setMarker(kind, p.id); changed = true; }
  }
  return changed;
}

// Switch between one and two commanders. Switching back to one drops the damage counted for the
// second commander, as if it had been counted down (life comes back when it was subtracted).
function setPartner(p, on) {
  p.partner = !!on;
  if (p.partner) return;
  p.tax[1] = 0;
  for (const q of store.state.players) {
    const vals = q.cmd[p.id];
    const v = vals ? vals[1] : 0;
    if (!v) continue;
    vals[1] = 0; // applyCmd refuses slot 2 now that p plays one commander
    if (!vals[0]) delete q.cmd[p.id];
    if (store.state.settings.cmdAffectsLife) addLife(q, v);
  }
  pruneAttacks();
}

// ---------------------------------------------------------------- each opponent loses life

const DRAIN_MAX = 99;
const DRAIN_GAINS = ['none', 'once', 'sum'];

// Every opponent of p still in the game loses n life; p gains nothing, n once, or as much as they lost
// together. One undo group of p. Returns an error key or null.
function drain(p, n, gain) {
  if (store.state.phase !== 'running' || outOfGame(p)) return 'err.notPossible';
  if (!Number.isInteger(n) || n < 1 || n > DRAIN_MAX || !DRAIN_GAINS.includes(gain)) return 'err.notPossible';
  const targets = VL.opponentsOf(store.state, p); // before anyone loses life: a whole team loses for each player
  const group = crypto.randomBytes(4).toString('hex');
  for (const o of targets) addLife(o, -n, p.id, group, { drain: true });
  if (gain !== 'none') addLife(p, gain === 'sum' ? n * targets.length : n, p.id, group, { drain: true });
  return null;
}

// ---------------------------------------------------------------- conceding

// p gives up (or takes it back). As when a player leaves a game of Magic, their turn ends and their
// markers go to the player on turn; without turn tracking the markers become free. In Two-Headed Giant
// the whole team is out, so this counts for the team mates too.
function concede(p, on) {
  const state = store.state;
  if (VL.concedeState(p, state) !== (on ? 'on' : 'off')) return 'err.notPossible';
  p.conceded = !!on;
  if (!on || VL.winner(state)) return null;
  const t = state.turn;
  const out = (VL.teamOf(p, state) || [p]).map((q) => q.id);
  if (t.status === 'running' && out.includes(t.order[t.active])) stepTurn(1);
  const next = VL.activePlayer(state);
  for (const kind of MARKERS) if (out.includes(state.markers[kind])) setMarker(kind, next && !VL.isDead(next, state) ? next.id : null);
  return null;
}

// ---------------------------------------------------------------- direct attacks
// An open attack waits in state.attacks until the defender says how much of it they block (or it is
// withdrawn). Answering applies the rest through addLife/changeCmd as one undo group of the defender.

const ATTACK_MAX = 99;

// Two players of the same team in Two-Headed Giant.
const teamMates = (a, b) => store.state.settings.sharedLife && !!a.team && a.team === b.team;

// Eliminated players and a finished game take no part in attacks.
const outOfGame = (p) => VL.isDead(p, store.state) || !!VL.winner(store.state);

// Returns an error key, or null when the attack was opened. from, to: player ids.
function attack(from, to, dmg, cmd, slot) {
  const state = store.state;
  const a = findPlayer(from);
  const d = findPlayer(to);
  if (!state.settings.directAttack || state.phase !== 'running' || !a || !d || a === d || teamMates(a, d)) return 'err.notPossible';
  if (outOfGame(a) || outOfGame(d)) return 'err.notPossible';
  if (!Number.isInteger(dmg) || dmg < 1 || dmg > ATTACK_MAX) return 'err.notPossible';
  if (!Number.isInteger(cmd) || cmd < 0 || cmd > dmg) return 'err.notPossible';
  if (slot !== 1 && !(slot === 2 && a.partner)) return 'err.notPossible';
  if (state.attacks.some((x) => x.from === from && x.to === to)) return 'err.attackOpen';
  state.attacks.push({ id: crypto.randomBytes(4).toString('hex'), from, to, dmg, cmd, slot, at: Date.now(), cancel: false });
  return null;
}

// block: of the normal part (dmg − cmd), blockCmd: of the commander part. by: the defender's id or 'gm'.
// Returns an error key, or null when applied. A second answer finds no attack and is refused.
function answerAttack(id, block, blockCmd, by) {
  const state = store.state;
  const at = state.attacks.find((x) => x.id === id);
  if (!at) return 'err.notPossible';
  if (!Number.isInteger(block) || block < 0 || block > at.dmg - at.cmd) return 'err.notPossible';
  if (!Number.isInteger(blockCmd) || blockCmd < 0 || blockCmd > at.cmd) return 'err.notPossible';
  const d = findPlayer(at.to);
  if (!d || !findPlayer(at.from) || (at.slot === 2 && !findPlayer(at.from).partner)) {
    withdrawAttack(id);
    return 'err.notPossible';
  }
  withdrawAttack(id);
  const group = crypto.randomBytes(4).toString('hex');
  const normal = at.dmg - at.cmd - block;
  const cmd = at.cmd - blockCmd;
  if (normal > 0) addLife(d, -normal, by, group, { src: at.from });
  if (cmd > 0) changeCmd(d, at.from, cmd, at.slot, by, group);
  // Combat damage to the monarch or the player with the initiative gives that marker to the attacker.
  // The first entry of the attack keeps which markers moved, so undoing the attack gives them back (revert).
  if (normal > 0 || cmd > 0) {
    const e = state.recent.find((x) => x.group === group);
    for (const kind of MARKERS) {
      if (state.markers[kind] !== d.id) continue;
      setMarker(kind, at.from);
      if (e) (e.markers ||= {})[kind] = at.from;
    }
  }
  return null;
}

// The defender asks to cancel an attack (cancel: true). Only the attacker can accept (withdraw) or
// decline (keepAttack); meanwhile the defender can still answer with a block.
function askCancelAttack(id, by) {
  const at = store.state.attacks.find((x) => x.id === id);
  if (!at || at.to !== by || at.cancel) return 'err.notPossible';
  at.cancel = true;
  return null;
}

function keepAttack(id, by) {
  const at = store.state.attacks.find((x) => x.id === id);
  if (!at || at.from !== by || !at.cancel) return 'err.notPossible';
  at.cancel = false;
  return null;
}

function withdrawAttack(id) {
  store.state.attacks = store.state.attacks.filter((x) => x.id !== id);
}

function clearAttacks() {
  store.state.attacks = [];
}

// Drops the attacks that no longer fit: a player left or is out, the game has a winner, they became
// team mates, the attacker has one commander again, or the mode is off. Runs before every broadcast.
function pruneAttacks() {
  const state = store.state;
  if (!state.attacks || !state.attacks.length) return;
  state.attacks = state.attacks.filter((x) => {
    const a = findPlayer(x.from);
    const d = findPlayer(x.to);
    return state.settings.directAttack && state.phase === 'running' && a && d && !teamMates(a, d) && (x.slot !== 2 || a.partner)
      && !outOfGame(a) && !outOfGame(d);
  });
}

// ---------------------------------------------------------------- game flow

// Draws a start player at random.
function drawStartPlayer() {
  const players = store.state.players;
  return players[crypto.randomInt(players.length)].id;
}

const ROLL_KINDS = { d6: () => crypto.randomInt(1, 7), d20: () => crypto.randomInt(1, 21), coin: () => (crypto.randomInt(2) ? 'heads' : 'tails') };

// Rolls a die or flips the coin for a player id or 'gm' and stores it as state.roll (with the player's name).
// Returns null for an unknown kind. The id grows with every roll, also across restarts.
function roll(kind, by) {
  if (typeof kind !== 'string' || !Object.hasOwn(ROLL_KINDS, kind)) return null;
  const at = roll.now();
  const prev = store.state.roll;
  const id = Math.max(prev ? prev.id + 1 : 0, at);
  store.state.roll = { id, kind, result: ROLL_KINDS[kind](), by, at };
  const p = by === 'gm' ? null : findPlayer(by);
  if (p) store.state.roll.name = p.name; // shown even after the player left
  return store.state.roll;
}
roll.now = () => Date.now(); // the clock; tests replace it

const MARKERS = ['monarch', 'initiative'];

// Gives a marker to a player, or to nobody (pid null).
function setMarker(kind, pid) {
  store.state.markers[kind] = pid;
}

function clearMarkers() {
  for (const kind of MARKERS) setMarker(kind, null);
}

function startGame() {
  const state = store.state;
  if (state.players.length === 0) return 'err.noPlayers';
  resetScores();
  clearMarkers();
  // Without the automatic draw the game master draws (or the table decides) later.
  state.startPlayerId = state.settings.autoStart ? drawStartPlayer() : null;
  state.phase = 'running';
  state.round += 1;
  initTurns();
  recap.start();
  return null;
}

// Removes a player from the game: commander damage, seat and place in the turn order go with them.
function removePlayer(id) {
  const state = store.state;
  state.players = state.players.filter((p) => p.id !== id);
  for (const p of state.players) delete p.cmd[id];
  if (state.startPlayerId === id) state.startPlayerId = null;
  for (const kind of MARKERS) if (state.markers[kind] === id) setMarker(kind, null);
  recent.forget(id);
  pruneAttacks();
  syncSeats();
  const t = state.turn;
  const k = t.order.indexOf(id);
  if (k < 0) return;
  if (t.status === 'running') {
    const wasActive = k === t.active;
    t.order.splice(k, 1);
    if (!t.order.length) state.turn = freshTurn();
    else if (wasActive) { t.active = k - 1; stepTurn(1); } // on to the next one who is still in
    else if (k < t.active) t.active -= 1;
  } else if (t.status === 'confirm') {
    t.status = 'seating';
  }
}

module.exports = {
  initTurns, beginConfirm, restartClock, setCombat, startTurns, stepTurn, confirmFrom, seatingChanged, resumeTurn,
  addLife, setLife, syncSharedLife, resetScores, changeCmd, setPartner,
  attack, answerAttack, askCancelAttack, keepAttack, withdrawAttack, clearAttacks, pruneAttacks,
  drain, concede,
  changePoison, changeTax, addCounter, changeCounter, removeCounter, revert,
  drawStartPlayer, roll, startGame, removePlayer, MARKERS, setMarker, clearMarkers,
};
