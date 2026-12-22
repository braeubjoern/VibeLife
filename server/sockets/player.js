// Player events: sign in (token, claim code or join), edit, leave, life and commander damage, turns.
'use strict';

const crypto = require('crypto');
const { MAX_PLAYERS, COLOR_IDS, AVATAR_IDS } = require('../config');
const { store, findPlayer, cleanName, colorTaken, avatarTaken, syncSeats, newPlayer } = require('../state');
const game = require('../game');
const recent = require('../recent');
const { sockets, redeemClaim } = require('../clients');
const { broadcast } = require('../broadcast');

const ROLL_GAP_MS = 2000;
const lastRoll = new Map(); // player id -> time of the last roll (memory only)

module.exports = ({ io, socket, on, ack, currentPlayer, removePlayer }) => {
  on('display:hello', () => {
    socket.data.isDisplay = true;
    broadcast();
  });

  on('player:hello', (data, cb) => {
    const token = data && data.token;
    // Until the game master decides, the phone keeps its login and waits.
    if (store.pendingRestore) return ack(cb, { ok: false, pending: true });
    const p = token && store.state.players.find((x) => x.token === token);
    if (p) {
      sockets.set(socket.id, p.id);
      ack(cb, { ok: true, id: p.id });
      broadcast();
    } else {
      ack(cb, { ok: false });
    }
  });

  on('player:claim', (data, cb) => {
    const code = data && typeof data.code === 'string' ? data.code : '';
    const id = redeemClaim(code);
    const p = id && findPlayer(id);
    if (!p) return ack(cb, { error: 'err.claimInvalid' });
    // New token: the old device can no longer reconnect as this player.
    p.token = crypto.randomUUID();
    for (const [sid, pid] of sockets) {
      if (pid === p.id && sid !== socket.id) {
        sockets.delete(sid);
        io.to(sid).emit('replaced');
      }
    }
    sockets.set(socket.id, p.id);
    ack(cb, { ok: true, id: p.id, token: p.token });
    io.emit('claimed', { id: p.id });
    broadcast();
  });

  on('player:join', (data, cb) => {
    const state = store.state;
    if (store.pendingRestore) return ack(cb, { error: 'err.restorePending' });
    if (state.phase !== 'lobby') return ack(cb, { error: 'err.running' });
    if (state.players.length >= MAX_PLAYERS) return ack(cb, { error: 'err.maxPlayers', params: { n: MAX_PLAYERS } });
    const name = cleanName(data && data.name);
    if (!name) return ack(cb, { error: 'err.name' });
    const color = data && data.color;
    if (!COLOR_IDS.has(color)) return ack(cb, { error: 'err.color' });
    if (colorTaken(color)) return ack(cb, { error: 'err.colorTaken' });
    const avatar = data && data.avatar;
    if (!AVATAR_IDS.has(avatar)) return ack(cb, { error: 'err.avatar' });
    if (avatarTaken(avatar)) return ack(cb, { error: 'err.avatarTaken' });
    const p = newPlayer({ name, color, avatar, life: state.settings.startingLife });
    state.players.push(p);
    syncSeats();
    sockets.set(socket.id, p.id);
    ack(cb, { ok: true, id: p.id, token: p.token });
    broadcast();
  });

  on('player:update', (data, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { error: 'err.notJoined' });
    if (data && data.avatar !== undefined) {
      if (!AVATAR_IDS.has(data.avatar)) return ack(cb, { error: 'err.avatarInvalid' });
      if (avatarTaken(data.avatar, p.id)) return ack(cb, { error: 'err.avatarTaken' });
    }
    if (data && data.name !== undefined) {
      const name = cleanName(data.name);
      if (!name) return ack(cb, { error: 'err.name' });
      p.name = name;
    }
    if (data && data.color !== undefined) {
      if (!COLOR_IDS.has(data.color)) return ack(cb, { error: 'err.colorInvalid' });
      if (colorTaken(data.color, p.id)) return ack(cb, { error: 'err.colorTaken' });
      p.color = data.color;
    }
    if (data && data.avatar !== undefined) p.avatar = data.avatar;
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:leave', (_d, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { ok: true });
    if (store.state.phase !== 'lobby') return ack(cb, { error: 'err.leaveRunning' });
    removePlayer(p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:life', (data, cb) => {
    const p = currentPlayer();
    const delta = Number(data && data.delta);
    if (!p || store.state.phase !== 'running' || ![-5, -1, 1, 5].includes(delta)) return ack(cb, { error: 'err.notPossible' });
    game.addLife(p, delta, p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:cmd', (data, cb) => {
    const p = currentPlayer();
    const delta = Number(data && data.delta);
    if (!p || store.state.phase !== 'running' || ![-1, 1].includes(delta)) return ack(cb, { error: 'err.notPossible' });
    game.changeCmd(p, data.fromId, delta, Number(data.slot) === 2 ? 2 : 1, p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  // Poison (±1), commander tax (±2) and the player's own counters (±1): only while the game runs.
  const running = (p) => p && store.state.phase === 'running';
  on('player:poison', (data, cb) => {
    const p = currentPlayer();
    const delta = Number(data && data.delta);
    if (!running(p) || ![-1, 1].includes(delta)) return ack(cb, { error: 'err.notPossible' });
    game.changePoison(p, delta, p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:tax', (data, cb) => {
    const p = currentPlayer();
    const delta = Number(data && data.delta);
    if (!running(p) || ![-2, 2].includes(delta)) return ack(cb, { error: 'err.notPossible' });
    game.changeTax(p, Number(data.slot) === 2 ? 2 : 1, delta, p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:counter', (data, cb) => {
    const p = currentPlayer();
    const delta = Number(data && data.delta);
    if (!running(p) || ![-1, 1].includes(delta)) return ack(cb, { error: 'err.notPossible' });
    game.changeCounter(p, data.id, delta, p.id);
    ack(cb, { ok: true });
    broadcast();
  });

  // Each opponent loses n life; gain: 'none', 'once' (n) or 'sum' (what they lost together).
  on('player:drain', (data, cb) => {
    const p = currentPlayer();
    const err = p ? game.drain(p, data && data.n, data && data.gain) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  // on = give up, off = take it back.
  on('player:concede', (data, cb) => {
    const p = currentPlayer();
    const err = p ? game.concede(p, !!(data && data.on)) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  // Direct attack: send damage (part of it commander damage) to an opponent; the opponent answers with a block.
  on('player:attack', (data, cb) => {
    const p = currentPlayer();
    const d = data || {};
    const err = p ? game.attack(p.id, d.to, d.dmg, d.cmd === undefined ? 0 : d.cmd, d.slot === undefined ? 1 : d.slot) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:attackWithdraw', (data, cb) => {
    const p = currentPlayer();
    const at = p && store.state.attacks.find((x) => x.id === (data && data.id));
    if (!at || at.from !== p.id) return ack(cb, { error: 'err.notPossible' });
    game.withdrawAttack(at.id);
    ack(cb, { ok: true });
    broadcast();
  });

  // The defender asks to cancel; the attacker accepts with player:attackWithdraw or declines here.
  on('player:attackCancel', (data, cb) => {
    const p = currentPlayer();
    const err = p ? game.askCancelAttack(data && data.id, p.id) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:attackKeep', (data, cb) => {
    const p = currentPlayer();
    const err = p ? game.keepAttack(data && data.id, p.id) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:block', (data, cb) => {
    const p = currentPlayer();
    const d = data || {};
    const at = p && store.state.attacks.find((x) => x.id === d.id);
    const err = at && at.to === p.id ? game.answerAttack(at.id, d.block, d.blockCmd, p.id) : 'err.notPossible';
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  // Reverts the player's own latest score change (recent.js: only within 10 s).
  on('player:undo', (_d, cb) => {
    const p = currentPlayer();
    if (!running(p) || !recent.undo(p.id)) return ack(cb, { error: 'err.nothingToUndo' });
    ack(cb, { ok: true });
    broadcast();
  });

  // Dice and coin: works in the lobby and in the game, one roll per player per 2 s.
  on('player:roll', (data, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { error: 'err.notJoined' });
    const now = game.roll.now();
    if (now - (lastRoll.get(p.id) || -Infinity) < ROLL_GAP_MS) return ack(cb, { error: 'err.tooFast' });
    if (!game.roll(data && data.kind, p.id)) return ack(cb, { error: 'err.notPossible' });
    lastRoll.set(p.id, now);
    ack(cb, { ok: true });
    broadcast();
  });

  // Monarch and Initiative: on = take it (from whoever has it), off = give it back (only if held).
  on('player:marker', (data, cb) => {
    const p = currentPlayer();
    const kind = data && data.kind;
    if (!running(p) || !game.MARKERS.includes(kind)) return ack(cb, { error: 'err.notPossible' });
    if (data.on) game.setMarker(kind, p.id);
    else if (store.state.markers[kind] === p.id) game.setMarker(kind, null);
    ack(cb, { ok: true });
    broadcast();
  });

  // Adding and removing own counters works in the lobby too.
  on('player:counterAdd', (data, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { error: 'err.notJoined' });
    const err = game.addCounter(p, data && data.name);
    if (err) return ack(cb, { error: err });
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:counterRemove', (data, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { error: 'err.notJoined' });
    game.removeCounter(p, data && data.id);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:partner', (data, cb) => {
    const p = currentPlayer();
    if (!p) return ack(cb, { error: 'err.notJoined' });
    game.setPartner(p, data && data.on);
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:confirmOrder', (data, cb) => {
    const p = currentPlayer();
    const t = store.state.turn;
    if (!p || t.status !== 'confirm' || t.order[t.confirmed] !== p.id) return ack(cb, { error: 'err.notPossible' });
    if (data && data.ok) {
      t.confirmed += 1;
      if (t.confirmed >= t.order.length) game.startTurns();
    } else {
      const prev = t.confirmed > 0 ? findPlayer(t.order[t.confirmed - 1]) : null;
      t.status = 'seating';
      t.issue = { by: p.name, after: prev ? prev.name : null };
    }
    ack(cb, { ok: true });
    broadcast();
  });

  // Only the player whose turn it is.
  const onTurn = (p) => {
    const t = store.state.turn;
    return p && t.status === 'running' && t.order[t.active] === p.id;
  };

  // Combat phase (active player, only with the turn timer): pauses the timer until it ends.
  on('player:combat', (data, cb) => {
    if (!onTurn(currentPlayer())) return ack(cb, { error: 'err.notYourTurn' });
    if (!(store.state.settings.turnTimer > 0)) return ack(cb, { error: 'err.noTimer' });
    game.setCombat(!!(data && data.on));
    ack(cb, { ok: true });
    broadcast();
  });

  on('player:endTurn', (_d, cb) => {
    if (!onTurn(currentPlayer())) return ack(cb, { error: 'err.notYourTurn' });
    game.stepTurn(1);
    ack(cb, { ok: true });
    broadcast();
  });
};
