// The game state: created fresh, loaded from STATE_FILE on start, saved after every change.
// store.state is the current session; it is replaced (not only changed) by a new session, so other
// modules always read it through store.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const VL = require('../public/common.js');
const I18N = require('../public/i18n.js');
const { STATE_FILE, VERSION, MAX_NAME, TABLE_SHAPES, mdnsName, ownUrl } = require('./config');
const { formatById } = require('./gamemodes');

function freshState() {
  return {
    version: VERSION, // server version that wrote this state
    phase: 'lobby', // 'lobby' | 'running'
    // turnTimer: null = no turn tracking, 0 = turns without time limit, otherwise seconds per turn
    settings: { format: 'commander', startingLife: 40, sharedLife: false, cmdAffectsLife: true, autoStart: true, animations: true, turnTimer: null, language: 'en', directAttack: false },
    players: [], // see newPlayer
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
    // The course of the running game for the recap after it, null in the lobby (see recap.js).
    history: null,
    turn: freshTurn(),
  };
}

// A player who just joined. partner = plays two commanders. cmd = commander damage received,
// { [opponent id]: [from their first commander, from their second] } (the second only counts while
// that opponent has partner = true); an opponent without damage has no entry. tax = commander tax
// per own commander. counters = own counters { id, name, value }. token logs the device in and is
// never sent to the pages (broadcast.publicPlayer).
function newPlayer({ name, color, avatar, life }) {
  return {
    id: crypto.randomUUID().slice(0, 8),
    token: crypto.randomUUID(),
    name,
    color,
    avatar,
    team: null, // 1..MAX_TEAMS or null
    partner: false,
    life,
    cmd: {},
    poison: 0,
    tax: [0, 0],
    counters: [],
    conceded: false, // gave up: out of the game, whatever the life total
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
    if (settings.publicUrl !== undefined && !(typeof settings.publicUrl === 'string' && ownUrl(settings.publicUrl))) delete settings.publicUrl;
    settings.sharedLife = !!settings.sharedLife;
    settings.autoStart = settings.autoStart !== false;
    settings.directAttack = !!settings.directAttack;
    delete settings.seatsPerDevice; // old setting: players now add seats on their phone themselves
    // The game data is used only if the same version wrote it (initialState), so it needs no
    // upgrading; only the settings carry over to newer versions and are completed above.
    const st = { ...base, ...s, settings };
    syncSeats(st);
    return { state: st, savedAt: fs.statSync(STATE_FILE).mtimeMs };
  } catch (e) {
    // No file yet: the first start. Anything else is worth a message and a copy to look at
    // (without the parser's own text: it quotes the file, which holds login tokens).
    if (e.code !== 'ENOENT') {
      console.error(`The saved game could not be read (${e.code || 'damaged'}). Starting anew, the file is kept as ${STATE_FILE}.broken.`);
      try { fs.copyFileSync(STATE_FILE, `${STATE_FILE}.broken`); } catch { /* unreadable */ }
    }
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
// Written to a second file first and then renamed, so a crash never leaves half a state file.
let saveTimer = null;
let writing = false; // a save is on its way
let saveNo = 0; // the newest save: an older one that is still being written must not replace it

function replaceStateFile(tmp) {
  try {
    fs.renameSync(tmp, STATE_FILE);
  } catch {
    // The file cannot be replaced (for example a single file mounted into a container): write into it.
    fs.copyFileSync(tmp, STATE_FILE);
    fs.rmSync(tmp, { force: true });
  }
}
const saveFailed = (e) => console.error('The game could not be saved:', e.message);

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (writing) return scheduleSave();
    writing = true;
    const no = ++saveNo;
    const tmp = `${STATE_FILE}.tmp`;
    const done = (err) => {
      writing = false;
      try {
        if (err) throw err;
        if (no === saveNo) replaceStateFile(tmp);
        else fs.rmSync(tmp, { force: true });
      } catch (e) {
        saveFailed(e);
      }
    };
    fs.mkdir(path.dirname(STATE_FILE), { recursive: true }, (err) => {
      if (err) return done(err);
      fs.writeFile(tmp, JSON.stringify(store.state), { mode: 0o600, flush: true }, done);
    });
  }, 300);
}

// Writes a save that is pending or still on its way right now (the server or the desktop app stops).
function flushSave() {
  if (!saveTimer && !writing) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  saveNo += 1;
  const tmp = `${STATE_FILE}.new`;
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(store.state), { mode: 0o600, flush: true });
    replaceStateFile(tmp);
  } catch (e) {
    saveFailed(e);
  }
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

function clampInt(n, min, max) {
  n = Math.round(Number(n));
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

store.state = initialState();

module.exports = {
  store, freshState, freshTurn, newPlayer, newSession, syncSeats, scheduleSave, flushSave,
  findPlayer, cleanName, colorTaken, avatarTaken, clampInt,
};
