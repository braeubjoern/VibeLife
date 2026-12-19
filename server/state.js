// The game state: created fresh, loaded from STATE_FILE on start, saved after every change.
// store.state is the current session; it is replaced (not only changed) by a new session, so other
// modules always read it through store.
'use strict';

const fs = require('fs');
const path = require('path');
const VL = require('../public/common.js');
const AVATARS = require('../public/avatars.js');
const I18N = require('../public/i18n.js');
const { STATE_FILE, VERSION, MAX_NAME, AVATAR_IDS, TABLE_SHAPES, mdnsName } = require('./config');
const { formatById } = require('./gamemodes');

function freshState() {
  return {
    version: VERSION, // server version that wrote this state
    phase: 'lobby', // 'lobby' | 'running'
    // turnTimer: null = no turn tracking, 0 = turns without time limit, otherwise seconds per turn
    settings: { format: 'commander', startingLife: 40, sharedLife: false, cmdAffectsLife: true, autoStart: true, animations: true, turnTimer: null, language: 'en', directAttack: false },
    // cmd: damage received per opposing commander; key fromId = first commander, fromId + ':2' = second
    // (only for an opponent with partner = true, i.e. two commanders)
    players: [], // { id, token, name, color, team (1..MAX_TEAMS or null), partner, life, cmd: { [key]: n } }
    startPlayerId: null,
    round: 0, // increments on every start, lets displays play the draw animation once
    // One seat per player; x/y = position (0..1) around the table, pid = player sitting there.
    table: { shape: 'square', seats: [] },
    // Who holds the Monarch and Initiative markers (player id or null), at most one holder each.
    markers: { monarch: null, initiative: null },
    // The last score changes, newest last (see recent.js).
    recent: [],
    // The latest dice or coin roll { id, kind, result, by, at } or null (see game.roll).
    roll: null,
    // Open direct attacks { id, from, to, dmg, cmd, slot, at } waiting for the defender's block (see game.attack).
    attacks: [],
    turn: freshTurn(),
  };
}

// status: 'off' | 'seating' (game master arranges the table) | 'confirm' (players confirm the order one by one)
//         | 'running' (turns are being played)
function freshTurn() {
  return { status: 'off', order: [], confirmed: 0, active: 0, startedAt: 0, combatAt: 0, number: 0, issue: null };
}

const store = {
  state: null,
  // A session saved before the restart that still has players waits here until the game master
  // chooses in the console whether to continue it or to start a new one: { state, savedAt }.
  pendingRestore: null,
};

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    const base = freshState();
    const settings = { ...base.settings, ...(s.settings || {}) };
    // Unknown values (e.g. a format that no longer exists) fall back to working ones.
    if (!formatById(settings.format)) settings.format = settings.startingLife === 20 ? 'life20' : 'custom';
    if (!I18N.ids.includes(settings.language)) settings.language = base.settings.language;
    if (settings.mdnsName !== undefined && (typeof settings.mdnsName !== 'string' || mdnsName(settings.mdnsName) === null)) delete settings.mdnsName;
    settings.sharedLife = !!settings.sharedLife;
    settings.autoStart = settings.autoStart !== false;
    settings.directAttack = !!settings.directAttack;
    delete settings.seatsPerDevice; // old setting: players now add seats on their phone themselves
    const st = { ...base, ...s, settings };
    st.markers = { ...base.markers, ...(s.markers || {}) }; // sessions saved before the markers existed
    if (!Array.isArray(st.recent)) st.recent = []; // sessions saved before changes were recorded
    if (!st.roll || typeof st.roll !== 'object') st.roll = null; // sessions saved before rolls existed
    // sessions saved before direct attacks existed; malformed entries are dropped
    st.attacks = Array.isArray(s.attacks) ? s.attacks.filter((a) => a && typeof a.id === 'string' && typeof a.from === 'string' && typeof a.to === 'string') : [];
    syncSeats(st);
    for (const p of st.players) if (!AVATAR_IDS.has(p.avatar)) p.avatar = freeAvatar(st);
    for (const p of st.players) {
      p.partner = !!p.partner;
      // sessions saved before poison, commander tax and own counters existed
      if (!Number.isInteger(p.poison)) p.poison = 0;
      if (!Array.isArray(p.tax) || p.tax.length !== 2) p.tax = [0, 0];
      if (!Array.isArray(p.counters)) p.counters = [];
    }
    return { state: st, savedAt: fs.statSync(STATE_FILE).mtimeMs };
  } catch {
    return null;
  }
}

// Empty session that keeps the game master's settings, round counter and table shape.
function newSession(old) {
  const st = freshState();
  st.settings = old.settings;
  st.round = old.round || 0;
  st.table.shape = old.table.shape;
  return st;
}

function initialState() {
  const saved = loadState();
  if (!saved) return freshState();
  // After an update a new session always starts (settings and table shape are kept): old logins and
  // game data may not fit the new version.
  if (saved.state.version !== VERSION) {
    console.log(`Saved session is from version ${saved.state.version || 'unknown'}, this is ${VERSION}: starting a new session.`);
    return newSession(saved.state);
  }
  if (!saved.state.players.length) return saved.state; // nothing worth asking about, keep the settings
  store.pendingRestore = saved;
  return newSession(saved.state);
}

// Keep exactly one seat per player. When the count changes, the seats are laid out anew
// (custom positions are lost) but everybody keeps their place in the clockwise order.
function syncSeats(st = store.state) {
  if (!st.table || !Array.isArray(st.table.seats)) st.table = { shape: 'square', seats: [] };
  if (!TABLE_SHAPES.includes(st.table.shape)) st.table.shape = 'square';
  const ids = new Set(st.players.map((p) => p.id));
  const seen = new Set();
  for (const seat of st.table.seats) {
    if (!ids.has(seat.pid) || seen.has(seat.pid)) seat.pid = null;
    if (seat.pid) seen.add(seat.pid);
  }
  const n = st.players.length;
  if (st.table.seats.length === n) return;
  const order = VL.seatOrder(st.table).map((x) => x.pid);
  while (order.length > n) {
    const empty = order.lastIndexOf(null);
    order.splice(empty >= 0 ? empty : order.length - 1, 1);
  }
  while (order.length < n) order.push(null);
  st.table.seats = VL.tableLayout(st.table.shape, n).map((pos, i) => ({ ...pos, pid: order[i] }));
}

// ---------- saving
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.mkdir(path.dirname(STATE_FILE), { recursive: true }, () => {
      fs.writeFile(STATE_FILE, JSON.stringify(store.state), { mode: 0o600 }, () => {});
    });
  }, 300);
}

// Writes a pending save right away (the desktop app calls it before quitting).
function flushSave() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(store.state), { mode: 0o600 });
}

// ---------- players
function findPlayer(id) {
  return store.state.players.find((p) => p.id === id);
}

function cleanName(name) {
  if (typeof name !== 'string') return null;
  const n = name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!n) return null;
  return Array.from(n).slice(0, MAX_NAME).join('');
}

function colorTaken(color, exceptId) {
  return store.state.players.some((p) => p.color === color && p.id !== exceptId);
}

function avatarTaken(avatar, exceptId) {
  return store.state.players.some((p) => p.avatar === avatar && p.id !== exceptId);
}

function freeAvatar(st = store.state) {
  const used = new Set(st.players.map((p) => p.avatar));
  return AVATARS.ids.find((id) => !used.has(id)) || AVATARS.ids[0];
}

function clampInt(n, min, max) {
  n = Math.round(Number(n));
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

store.state = initialState();

module.exports = {
  store, freshState, freshTurn, newSession, syncSeats, scheduleSave, flushSave,
  findPlayer, cleanName, colorTaken, avatarTaken, clampInt,
};
