// Console events: PIN login and changes, the action log, the session (restore, start, reset),
// players and settings.
'use strict';

const VL = require('../../public/common.js');
const I18N = require('../../public/i18n.js');
const { ENV_PIN, MAX_TEAMS, COLOR_IDS, AVATAR_IDS, mdnsName, ownUrl } = require('../config');
const { formatById } = require('../gamemodes');
const { store, freshTurn, newSession, findPlayer, cleanName, colorTaken, avatarTaken, clampInt } = require('../state');
const game = require('../game');
const recap = require('../recap');
const { pinMissing, setPin, tryPin } = require('../pin');
const { sockets, claims, createClaim, CLAIM_TTL_MS } = require('../clients');
const { isLocalRequest, pinFromEnvOnly, plainIp, clientAddress, learnProxy, joinUrl } = require('../network');
const { readLogTail, logEvent } = require('../log');
const { broadcast } = require('../broadcast');
const { qrSvg } = require('../http');
const mdns = require('../mdns');

module.exports = ({ io, socket, on, ack, adminOn, removePlayer }) => {
  // ---------- PIN
  const attempt = (pin) => tryPin(clientAddress(socket.handshake), plainIp(socket.handshake.address), pin);
  on('admin:auth', (data, cb) => {
    const pin = data && data.pin;
    socket.data.isAdmin = false;
    if (pin === undefined || pin === null || pin === '') return ack(cb, { ok: false }); // log out
    const { ok, wait } = attempt(pin);
    if (wait) return ack(cb, { ok: false, error: 'err.pinLocked', params: { s: wait } });
    socket.data.isAdmin = ok;
    if (ok) learnProxy(socket.handshake);
    ack(cb, { ok });
  });

  // First start: no PIN yet. Only the server machine itself may set it.
  on('admin:setupPin', (data, cb) => {
    if (!pinMissing()) return ack(cb, { error: 'err.pinExists' });
    if (!isLocalRequest(socket.handshake)) return ack(cb, { error: 'err.pinLocal' });
    if (pinFromEnvOnly()) return ack(cb, { error: 'err.pinEnvFirst' });
    const err = setPin(data && data.pin);
    if (err) return ack(cb, err);
    socket.data.isAdmin = true;
    ack(cb, { ok: true });
    broadcast();
  });

  // Change the PIN in the console: needs the current one (counted like a login attempt). Other
  // consoles that are logged in are logged out and have to use the new PIN.
  on('admin:changePin', (data, cb) => {
    if (!socket.data.isAdmin) return ack(cb, { error: 'err.noAdmin' });
    if (ENV_PIN) return ack(cb, { error: 'err.pinEnv' });
    const { ok, wait } = attempt(data && data.current);
    if (wait) return ack(cb, { error: 'err.pinLocked', params: { s: wait } });
    if (!ok) return ack(cb, { error: 'err.pinCurrent' });
    const err = setPin(data && data.pin);
    if (err) return ack(cb, err);
    for (const s of io.of('/').sockets.values()) {
      if (s !== socket && s.data.isAdmin) {
        s.data.isAdmin = false;
        s.emit('admin:revoked');
      }
    }
    ack(cb, { ok: true });
  });

  // "View log" in the console: the end of the action log (admin only; it holds IP addresses).
  on('admin:log', (_data, cb) => {
    if (!socket.data.isAdmin) return ack(cb, { error: 'err.noAdmin' });
    ack(cb, { ok: true, ...readLogTail() });
  });

  // ---------- session
  // After a restart: continue the saved session or start a new one (keeping the settings).
  adminOn('admin:restore', ({ restore }) => {
    const saved = store.pendingRestore;
    if (!saved) return 'err.nothingToRestore';
    store.state = restore ? saved.state : newSession(saved.state);
    store.pendingRestore = null;
    if (restore) {
      recap.resume(saved.savedAt);
      game.resumeTurn(saved.savedAt);
    }
    logEvent(restore ? 'session restored' : 'new session started');
    sockets.clear();
    claims.clear();
    // Phones log in again: into their old seat, or onto the join screen of the new session.
    setImmediate(() => io.emit('resession'));
  });

  adminOn('admin:start', () => game.startGame());

  adminOn('admin:rerollStart', () => {
    const state = store.state;
    if (state.phase !== 'running' || !state.players.length) return 'err.notRunning';
    state.startPlayerId = game.drawStartPlayer();
    state.round += 1;
    game.initTurns();
  });

  adminOn('admin:restart', () => game.startGame()); // new round, same players

  adminOn('admin:toLobby', () => {
    const state = store.state;
    state.phase = 'lobby';
    state.startPlayerId = null;
    state.turn = freshTurn();
    game.resetScores();
    game.clearMarkers();
  });

  // id null = nobody holds the marker
  adminOn('admin:marker', ({ kind, id }) => {
    if (!game.MARKERS.includes(kind)) return 'err.notPossible';
    if (id !== null && !findPlayer(id)) return 'err.playerNotFound';
    game.setMarker(kind, id);
  });

  adminOn('admin:roll', ({ kind }) => {
    if (!game.roll(kind, 'gm')) return 'err.notPossible';
  });

  adminOn('admin:resetAll', () => {
    logEvent('new session started (reset)');
    store.state = newSession(store.state);
    sockets.clear();
    claims.clear();
    io.emit('kicked');
  });

  // ---------- players
  // Not via adminOn: it answers with data and changes no shared state.
  on('admin:claimCode', async (data, cb) => {
    if (!socket.data.isAdmin) return ack(cb, { error: 'err.noAdmin' });
    const p = findPlayer(data && data.id);
    if (!p) return ack(cb, { error: 'err.playerNotFound' });
    const url = `${joinUrl(socket.handshake.headers.host)}?claim=${createClaim(p.id)}`;
    const svg = await qrSvg(url);
    ack(cb, { ok: true, url, svg, minutes: CLAIM_TTL_MS / 60000 });
  });

  adminOn('admin:kick', ({ id }) => {
    if (!findPlayer(id)) return 'err.playerNotFound';
    removePlayer(id);
  });

  adminOn('admin:edit', ({ id, name, color, avatar }) => {
    const p = findPlayer(id);
    if (!p) return 'err.playerNotFound';
    if (avatar !== undefined) {
      if (!AVATAR_IDS.has(avatar)) return 'err.avatarInvalid';
      if (avatarTaken(avatar, id)) return 'err.avatarTaken';
      p.avatar = avatar;
    }
    if (name !== undefined) {
      const n = cleanName(name);
      if (!n) return 'err.nameInvalid';
      p.name = n;
    }
    if (color !== undefined) {
      if (!COLOR_IDS.has(color)) return 'err.colorInvalid';
      if (colorTaken(color, id)) return 'err.colorTaken';
      p.color = color;
    }
  });

  adminOn('admin:team', ({ id, team }) => {
    const p = findPlayer(id);
    if (!p) return 'err.playerNotFound';
    if (team === null || team === '' || team === 0 || team === '0') p.team = null;
    else {
      const t = clampInt(team, 1, MAX_TEAMS);
      if (t === null) return 'err.teamInvalid';
      p.team = t;
    }
    if (store.state.phase === 'running') game.syncSharedLife();
    game.pruneAttacks();
  });

  adminOn('admin:life', ({ id, delta, value }) => {
    const p = findPlayer(id);
    if (!p) return 'err.playerNotFound';
    if (value !== undefined) {
      const v = clampInt(value, -999, 9999);
      if (v === null) return 'err.valueInvalid';
      game.setLife(p, v, 'gm');
    } else {
      const d = clampInt(delta, -100, 100);
      if (d === null) return 'err.valueInvalid';
      game.addLife(p, d, 'gm');
    }
  });

  adminOn('admin:cmd', ({ id, fromId, delta, slot }) => {
    const p = findPlayer(id);
    const d = clampInt(delta, -100, 100);
    if (!p || d === null) return 'err.invalid';
    game.changeCmd(p, fromId, d, Number(slot) === 2 ? 2 : 1, 'gm');
  });

  adminOn('admin:poison', ({ id, delta }) => {
    const p = findPlayer(id);
    const d = clampInt(delta, -100, 100);
    if (!p || d === null) return 'err.invalid';
    game.changePoison(p, d, 'gm');
  });

  adminOn('admin:tax', ({ id, slot, delta }) => {
    const p = findPlayer(id);
    const d = clampInt(delta, -100, 100);
    if (!p || d === null) return 'err.invalid';
    game.changeTax(p, Number(slot) === 2 ? 2 : 1, d, 'gm');
  });

  adminOn('admin:counter', ({ id, counterId, delta }) => {
    const p = findPlayer(id);
    const d = clampInt(delta, -100, 100);
    if (!p || d === null) return 'err.invalid';
    game.changeCounter(p, counterId, d, 'gm');
  });

  // The game master answers for an absent phone (no block) or withdraws an open attack.
  adminOn('admin:attackConfirm', ({ id }) => game.answerAttack(id, 0, 0, 'gm'));

  adminOn('admin:attackWithdraw', ({ id }) => {
    if (!store.state.attacks.some((x) => x.id === id)) return 'err.notPossible';
    game.withdrawAttack(id);
  });

  adminOn('admin:concede', ({ id, on: out }) => {
    const p = findPlayer(id);
    return p ? game.concede(p, !!out) : 'err.playerNotFound';
  });

  adminOn('admin:partner', ({ id, on: two }) => {
    const p = findPlayer(id);
    if (!p) return 'err.playerNotFound';
    game.setPartner(p, two);
  });

  // ---------- settings
  adminOn('admin:settings', ({ format, startingLife, sharedLife, cmdAffectsLife, autoStart, animations, turnTimer, language, directAttack, mdnsName: name, publicUrl }) => {
    const state = store.state;
    // Check everything first: a refused message changes nothing.
    const newName = name === undefined || name === null ? name : mdnsName(name); // '' = off, null = back to the default (MDNS_NAME)
    if (newName === null && name !== null) return 'err.mdnsInvalid';
    const newUrl = publicUrl === undefined ? undefined : ownUrl(publicUrl); // '' = back to the default (PUBLIC_URL, ALLOWED_HOSTS)
    if (newUrl === null) return 'err.ownUrlInvalid';
    if (language !== undefined && !I18N.ids.includes(language)) return 'err.languageUnknown';
    const timerOff = turnTimer === null || turnTimer === '';
    const newTimer = turnTimer === undefined || timerOff ? null : clampInt(turnTimer, 0, 3600);
    if (turnTimer !== undefined && !timerOff && newTimer === null) return 'err.timerInvalid';
    const newFormat = format === undefined ? null : formatById(format);
    if (format !== undefined && !newFormat) return 'err.formatUnknown';
    const newLife = startingLife === undefined ? null : clampInt(startingLife, 1, 999);
    if (startingLife !== undefined && newLife === null) return 'err.lifeInvalid';

    if (name !== undefined) {
      const before = mdns.localName();
      if (newName === null) delete state.settings.mdnsName;
      else state.settings.mdnsName = newName;
      if (mdns.localName() !== before) mdns.restartMdns();
    }
    // Own address for QR codes and links.
    if (newUrl) state.settings.publicUrl = newUrl;
    else if (newUrl === '') delete state.settings.publicUrl;
    if (language !== undefined) state.settings.language = language;
    if (turnTimer !== undefined) {
      const wasOn = VL.turnsOn(state);
      state.settings.turnTimer = newTimer;
      if (wasOn !== VL.turnsOn(state)) game.initTurns();
      if (!(newTimer > 0)) game.setCombat(false); // no timer, nothing to pause
    }
    if (format !== undefined) {
      const f = newFormat;
      state.settings.format = f.id;
      if (f.life) state.settings.sharedLife = !!f.shared; // a preset decides; a custom life keeps the mode
      if (f.life) {
        state.settings.startingLife = f.life;
        if (state.phase === 'lobby') game.resetScores();
      }
    }
    if (startingLife !== undefined) {
      state.settings.startingLife = newLife;
      // A life total that doesn't fit the chosen format makes it a custom setting.
      const f = formatById(state.settings.format);
      if (!f || f.life !== newLife) state.settings.format = 'custom';
      if (state.phase === 'lobby') game.resetScores();
    }
    if (sharedLife !== undefined) {
      state.settings.sharedLife = !!sharedLife;
      // Switching the mode by hand: a preset that no longer fits becomes a custom setting.
      const f = formatById(state.settings.format);
      if (f && f.life && !!f.shared !== state.settings.sharedLife) state.settings.format = 'custom';
    }
    if (state.phase === 'running' && (sharedLife !== undefined || format !== undefined)) game.syncSharedLife();
    if (cmdAffectsLife !== undefined) state.settings.cmdAffectsLife = !!cmdAffectsLife;
    if (autoStart !== undefined) state.settings.autoStart = !!autoStart;
    if (animations !== undefined) state.settings.animations = !!animations;
    if (directAttack !== undefined) state.settings.directAttack = !!directAttack;
    game.pruneAttacks(); // mode off, or a shared-life change that makes opponents team mates
  });
};
