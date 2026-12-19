// What clients see: publicState() is the state without secrets (tokens), sent to every client after
// each change by broadcast(), which also saves it.
'use strict';

const { ENV_PIN, VERSION, MDNS_DEFAULT, MAX_PLAYERS, MAX_TEAMS, MAX_NAME, PALETTE } = require('./config');
const { FORMATS } = require('./gamemodes');
const { store, scheduleSave } = require('./state');
const game = require('./game');
const { pinMissing } = require('./pin');
const { connectedCount } = require('./clients');
const mdns = require('./mdns');

let io = null; // the Socket.IO server, set by attach()
const attach = (server) => { io = server; };

function displayCount() {
  let n = 0;
  for (const s of io.of('/').sockets.values()) if (s.data.isDisplay) n++;
  return n;
}

function publicState() {
  const { state, pendingRestore } = store;
  const local = mdns.status();
  return {
    version: VERSION,
    localHost: local.host, // e.g. 'vibelife.local' once claimed (consoles reload the addresses then)
    localName: mdns.localName(), // configured name ('' = off), shown in the console's settings
    localDefault: MDNS_DEFAULT, // from MDNS_NAME (shown as the field's placeholder)
    localError: local.error, // the name could not be published
    pinSetup: pinMissing(),
    pinFromEnv: !!ENV_PIN, // set by ADMIN_PIN: cannot be changed in the console
    phase: state.phase,
    settings: state.settings,
    startPlayerId: state.startPlayerId,
    round: state.round,
    maxPlayers: MAX_PLAYERS,
    maxTeams: MAX_TEAMS,
    maxName: MAX_NAME,
    palette: PALETTE,
    formats: FORMATS,
    table: state.table,
    turn: state.turn,
    markers: state.markers,
    recent: state.recent,
    roll: state.roll,
    attacks: state.attacks,
    serverNow: Date.now(),
    displays: displayCount(),
    restore: pendingRestore && {
      phase: pendingRestore.state.phase,
      players: pendingRestore.state.players.map((p) => p.name),
      savedAt: pendingRestore.savedAt,
    },
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      team: p.team || null,
      partner: !!p.partner,
      life: p.life,
      cmd: p.cmd,
      poison: p.poison,
      tax: p.tax,
      counters: p.counters,
      connected: connectedCount(p.id) > 0,
    })),
  };
}

function broadcast() {
  // Score changes can eliminate a player or end the game: their open attacks go before anyone sees them.
  game.pruneAttacks();
  io.emit('state', publicState());
  if (!store.pendingRestore) scheduleSave(); // keep the saved session on disk until the decision
}
mdns.onChange(broadcast);

module.exports = { attach, publicState, broadcast };
