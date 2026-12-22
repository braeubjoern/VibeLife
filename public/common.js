// Shared helpers for the server, the dashboard/console and the player pages.
// Default player names come from the 200 avatars (public/avatars.js): each animal + item
// combination is a name and an avatar at once.
const VL_AVATARS = typeof VLAvatars !== 'undefined' ? VLAvatars : require('./avatars.js');

const VL = {
  colorHex(state, id) {
    const c = state.palette.find((x) => x.id === id);
    return c ? c.hex : '#666';
  },
  // Black or white text, whichever reads better on the given background.
  textOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    return L > 0.35 ? '#111' : '#fff';
  },
  esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  },
  POISON_OUT: 10,
  POISON_OUT_TEAM: 15,
  // Two-Headed Giant team (shared life): the team mates of p, p included; otherwise null.
  teamOf(p, state) {
    return state && state.settings && state.settings.sharedLife && p.team ? state.players.filter((q) => q.team === p.team) : null;
  },
  // Poison counted against p: the team's total in Two-Headed Giant, else p's own.
  poisonOf(p, state) {
    const team = VL.teamOf(p, state);
    return team ? team.reduce((s, q) => s + (q.poison || 0), 0) : p.poison || 0;
  },
  poisonLethal(p, state) {
    return VL.poisonOf(p, state) >= (VL.teamOf(p, state) ? VL.POISON_OUT_TEAM : VL.POISON_OUT);
  },
  isDead(p, state) {
    const out = (q) => !!q.conceded || q.life <= 0 || VL.cmdValues(q).some((v) => v >= 21);
    // Two-Headed Giant: when one player loses (e.g. 21 commander damage), the whole team loses;
    // poison counts for the team (15).
    const team = VL.teamOf(p, state);
    if (team) return team.some(out) || VL.poisonLethal(p, state);
    return out(p) || VL.poisonLethal(p, state);
  },
  // What the concede button offers p: 'on' (give up), 'off' (take it back) or null (out or game over).
  concedeState(p, state) {
    if (state.phase !== 'running') return null;
    if (p.conceded) return 'off';
    return VL.isDead(p, state) || VL.winner(state) ? null : 'on';
  },
  // The opponents "each opponent loses life" hits: everybody still in who is not in p's team.
  opponentsOf(state, p) {
    return state.players.filter((o) => o.id !== p.id && !(p.team && o.team === p.team) && !VL.isDead(o, state));
  },
  // The player may undo this change: their own change to their own values, or their "each opponent loses".
  canUndo(e, pid) {
    return e.by === pid && (e.pid === pid || !!e.drain);
  },
  // Commander damage that p received from the opponent's commander n (1 or 2).
  // p.cmd = { [fromId]: [first commander, second commander] }.
  cmdValue(p, fromId, n = 1) {
    return (p.cmd[fromId] || [])[n - 1] || 0;
  },
  // All commander damage values p received, from every commander of every opponent.
  cmdValues(p) {
    return Object.values(p.cmd).flat();
  },
  // ---------- updates
  // Version of the files this browser last loaded (sent to the server for the action log).
  clientVersion() {
    try { return localStorage.getItem('vl-version') || ''; } catch { return ''; }
  },
  // Every state carries the server version. A page whose files come from another version (an update,
  // or the browser cache) fetches its files again past the cache and reloads – once per version.
  checkVersion(version) {
    if (typeof window === 'undefined' || !version) return false;
    if (!VL.pageVersion) {
      let known = null;
      try { known = localStorage.getItem('vl-version'); } catch {}
      VL.pageVersion = version;
      // First visit: the files were just loaded, so nothing to refresh.
      if (known === null || known === version) {
        try { localStorage.setItem('vl-version', version); } catch {}
        return false;
      }
    } else if (VL.pageVersion === version) return false;
    try {
      localStorage.setItem('vl-version', version);
      if (sessionStorage.getItem('vl-reloaded') === version) return false; // reloaded already: no loop
      sessionStorage.setItem('vl-reloaded', version);
    } catch {
      return false; // no storage: a reload could not tell that it already happened
    }
    const urls = [location.pathname, ...[...document.scripts].map((s) => s.src), ...[...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href)].filter(Boolean);
    Promise.all(urls.map((u) => fetch(u, { cache: 'reload' }).catch(() => {}))).then(() => {
      // A seat of a shared phone reloads the whole split screen.
      try { (window.top || window).location.reload(); } catch { location.reload(); }
    });
    return true;
  },
  teamsUsed(state) {
    return state.players.some((p) => p.team);
  },
  // Opposing sides: one per team (by team number), then every player without a team on their own.
  sides(state) {
    const teams = new Map();
    const solo = [];
    for (const p of state.players) {
      if (!p.team) { solo.push({ team: null, players: [p] }); continue; }
      if (!teams.has(p.team)) teams.set(p.team, { team: p.team, players: [] });
      teams.get(p.team).players.push(p);
    }
    return [...[...teams.values()].sort((a, b) => a.team - b.team), ...solo];
  },
  // The side that is left standing once every other side is out, or null.
  winner(state) {
    if (state.phase !== 'running') return null;
    const sides = VL.sides(state);
    if (sides.length < 2) return null;
    const alive = sides.filter((s) => s.players.some((p) => !VL.isDead(p, state)));
    return alive.length === 1 ? alive[0] : null;
  },
  sideName(side) {
    return side.team ? `Team ${side.team}` : side.players[0].name; // "Team" reads the same in English and German
  },

  // ---------- table & seating
  // Seat positions (0..1 within the table area) for n seats, numbered clockwise from the top left.
  tableLayout(shape, n) {
    const out = [];
    if (shape === 'rect') {
      // Long table: seats along both long sides, top left→right, bottom right→left.
      const top = Math.ceil(n / 2), bottom = n - top;
      for (let i = 0; i < top; i++) out.push({ x: 0.1 + 0.8 * (i + 0.5) / top, y: 0.1 });
      for (let i = 0; i < bottom; i++) out.push({ x: 0.9 - 0.8 * (i + 0.5) / bottom, y: 0.9 });
    } else if (shape === 'square') {
      // Evenly around all four sides.
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n) * 4, side = Math.floor(t), f = t - side, a = 0.12 + 0.76 * f;
        out.push([{ x: a, y: 0.08 }, { x: 0.92, y: a }, { x: 1 - a, y: 0.92 }, { x: 0.08, y: 1 - a }][side]);
      }
    } else {
      for (let i = 0; i < n; i++) {
        const t = -Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n;
        out.push({ x: 0.5 + 0.42 * Math.cos(t), y: 0.5 + 0.4 * Math.sin(t) });
      }
    }
    return out
      .map((p) => ({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }))
      .sort((a, b) => VL.seatKey(a) - VL.seatKey(b));
  },
  // Clockwise angle of a seat around the table centre (screen coordinates), counted from the top left.
  seatKey(s) {
    const start = (-160 * Math.PI) / 180;
    return (Math.atan2(s.y - 0.5, s.x - 0.5) - start + 4 * Math.PI) % (2 * Math.PI);
  },
  // Seats in clockwise order around the table, counted from the top left.
  seatOrder(table) {
    return table.seats.map((s, i) => ({ ...s, index: i })).sort((a, b) => VL.seatKey(a) - VL.seatKey(b));
  },
  seatingComplete(state) {
    return state.table.seats.length > 0 && state.table.seats.every((s) => s.pid);
  },
  // Player ids clockwise around the table, starting with startId.
  orderFrom(state, startId) {
    const ids = VL.seatOrder(state.table).map((s) => s.pid).filter(Boolean);
    const k = Math.max(0, ids.indexOf(startId));
    return ids.slice(k).concat(ids.slice(0, k));
  },

  // ---------- turns
  turnsOn(state) {
    return state.settings.turnTimer !== null && state.settings.turnTimer !== undefined;
  },
  activePlayer(state) {
    const t = state.turn;
    if (!t || t.status !== 'running') return null;
    return state.players.find((p) => p.id === t.order[t.active]) || null;
  },
  // Player who has to confirm the seating next.
  confirmPlayer(state) {
    const t = state.turn;
    if (!t || t.status !== 'confirm') return null;
    return state.players.find((p) => p.id === t.order[t.confirmed]) || null;
  },
  // Milliseconds left in the current turn (negative = overtime), or null without a time limit.
  turnLeft(state, serverNow) {
    const t = state.turn;
    if (!t || t.status !== 'running' || !(state.settings.turnTimer > 0)) return null;
    // In the combat phase the clock stands at the moment it was paused.
    return t.startedAt + state.settings.turnTimer * 1000 - (t.combatAt || serverNow);
  },
  // Combat phase running: the turn timer is paused.
  inCombat(state) {
    const t = state && state.turn;
    return !!(t && t.status === 'running' && t.combatAt && state.settings.turnTimer > 0);
  },
  fmtTime(ms) {
    const neg = ms < 0;
    const s = Math.ceil(Math.abs(ms) / 1000);
    return `${neg ? '+' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  },
  // Refresh every [data-turn-timer] element; call it a few times per second.
  tickTimers(state, clockOffset) {
    const left = state ? VL.turnLeft(state, Date.now() + clockOffset) : null;
    const paused = VL.inCombat(state);
    document.querySelectorAll('[data-turn-timer]').forEach((el) => {
      el.textContent = left === null ? '' : (paused ? '⏸ ' : '') + VL.fmtTime(left);
      el.classList.toggle('paused', paused);
      el.classList.toggle('low', left !== null && left >= 0 && left <= 15000);
      el.classList.toggle('over', left !== null && left < 0);
    });
  },
  // Display name of a format, colour or avatar in the current language (pages only, needs i18n.js).
  formatName(f) {
    return f.id === 'custom' ? I18N.t('fmt.customName') : f.name;
  },
  colorName(c) {
    return I18N.t('color.' + c.id);
  },
  avatarName(a) {
    return VL_AVATARS.name(a.id || a, I18N.lang);
  },
  // Below 30 % of the starting life a player's avatar looks battered (only while the game runs).
  isHurt(p, state) {
    return state.phase === 'running' && p.life < state.settings.startingLife * 0.3;
  },
  // The player's avatar SVG, battered when hurt.
  avatarSvg(state, p) {
    return VL_AVATARS.svg(p.avatar, { hurt: VL.isHurt(p, state) });
  },
  // A random default player and its avatar: an animal with an item, no human names, so nobody is
  // assigned a gender. English "Lantern Otter", German "Otter mit Laterne"; the avatar is the
  // same combination. Names in `takenNames` (any case), avatars in `takenAvatars` and names longer
  // than `max` characters are not used.
  randomPick(lang, takenNames = [], takenAvatars = [], max = 28) {
    const l = lang === 'de' ? 'de' : 'en';
    const names = new Set(takenNames.map((n) => String(n).toLowerCase()));
    const avs = new Set(takenAvatars);
    const free = VL_AVATARS.ids.filter((id) => {
      const n = VL_AVATARS.name(id, l);
      return !avs.has(id) && !names.has(n.toLowerCase()) && Array.from(n).length <= max;
    });
    const id = free.length ? free[Math.floor(Math.random() * free.length)] : VL_AVATARS.ids[0];
    return { name: VL_AVATARS.name(id, l), avatar: id };
  },
  randomName(lang, taken = [], max = 28) {
    return VL.randomPick(lang, taken, [], max).name;
  },
  // `count` random avatar ids that are not in `exclude` (for the choice under the name).
  randomAvatars(count, exclude = []) {
    const ex = new Set(exclude);
    const pool = VL_AVATARS.ids.filter((id) => !ex.has(id));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  },
  // Vibrate only after the first tap: browsers block (and log) vibration before any user gesture.
  buzz(ms = 12) {
    const ua = navigator.userActivation;
    if (navigator.vibrate && (!ua || ua.hasBeenActive)) navigator.vibrate(ms);
  },
  // Commander damage counters of player p, one row per opponent ('' without opponents). An opponent
  // with two commanders gets two compact counters in the same row. btn: extra button attributes.
  cmdRowsHtml(state, p, btn = '') {
    const b = (o, d, slot) => `<button type="button" class="cbtn" ${btn} data-from="${o.id}"${slot ? ` data-slot="${slot}"` : ''} data-d="${d}">${d < 0 ? '−' : '+'}</button>`;
    return state.players.filter((o) => o.id !== p.id).map((o) => {
      const oh = VL.colorHex(state, o.color);
      const who = `<span class="cmd-who" style="--oc:${oh}"><i class="cmd-dot"></i>${VL.esc(o.name)}</span>`;
      if (!o.partner) {
        const v = VL.cmdValue(p, o.id);
        return `<div class="cmd-row ${v >= 21 ? 'lethal' : ''}">${who}${b(o, -1)}<span class="cmd-val">${v}</span>${b(o, 1)}</div>`;
      }
      const step = (n) => {
        const v = VL.cmdValue(p, o.id, n);
        return `<div class="cstep ${v >= 21 ? 'lethal' : ''}" role="group" aria-label="${VL.esc(I18N.t('game.cmdN', { n, name: o.name }))}">
          ${b(o, -1, n)}<span class="cmd-val"><small>${n}</small>${v}</span>${b(o, 1, n)}</div>`;
      };
      return `<div class="cmd-row partner">${who}${step(1)}${step(2)}</div>`;
    }).join('');
  },
  // Rows for poison, commander tax (one per own commander) and the player's own counters.
  // Buttons: class cbtn, data-k = poison | tax | ctr, data-d = step; remove: class ctr-del.
  countersHtml(state, p, btn = '') {
    const t = I18N.t;
    const b = (k, d, extra = '') => `<button type="button" class="cbtn" ${btn} data-k="${k}"${extra} data-d="${d}">${d < 0 ? '−' : '+'}</button>`;
    const row = (label, k, step, value, extra = '', cls = '') =>
      `<div class="ctr-row ${cls}"><span class="ctr-name">${label}</span>${b(k, -step, extra)}<span class="cmd-val">${value}</span>${b(k, step, extra)}</div>`;
    const tax = p.tax || [0, 0];
    // Two-Headed Giant: the team's total against 15 next to the label.
    const team = VL.teamOf(p, state)
      ? ` <small class="ctr-team">${VL.esc(t('ctr.team', { n: VL.poisonOf(p, state), max: VL.POISON_OUT_TEAM }))}</small>` : '';
    const rows = [row(VL.esc(t('ctr.poison')) + team, 'poison', 1, p.poison || 0, '', VL.poisonLethal(p, state) ? 'lethal' : '')];
    if (p.partner) for (const n of [1, 2]) rows.push(row(VL.esc(t('ctr.taxN', { n })), 'tax', 2, tax[n - 1], ` data-slot="${n}"`));
    else rows.push(row(VL.esc(t('ctr.tax')), 'tax', 2, tax[0], ' data-slot="1"'));
    for (const c of p.counters || []) {
      const label = `${VL.esc(c.name)}<button type="button" class="ctr-del" ${btn} data-id="${VL.esc(c.id)}" aria-label="${VL.esc(t('ctr.removeQ', { name: c.name }))}">×</button>`;
      rows.push(row(label, 'ctr', 1, c.value, ` data-id="${VL.esc(c.id)}"`));
    }
    return rows.join('');
  },
  CHANGE_BADGE_MS: 4000, // how long the dashboard shows a change
  UNDO_BTN_MS: 8000, // how long the phone offers "undo" after the player's own change
  // Short text for a recorded change (state.recent entry), HTML-escaped: "\u22125", "+3 \u2694 Ben", "+1 \u2620",
  // "+2 Tax", "+1 Energy"; " \u00b7 GM" when the console made it.
  changeLabel(state, e) {
    const { lead, name, gm } = VL.changeParts(state, e);
    return lead + (name ? ' ' + name : '') + gm;
  },
  // The same text in parts, so the dashboard can shorten only the name: { lead: "+3 \u2694", name: "Ben", gm: " \u00b7 GM" }.
  changeParts(state, e) {
    const t = I18N.t;
    let lead = (e.delta > 0 ? '+' : '\u2212') + Math.abs(e.delta);
    let name = '';
    if (e.kind === 'cmd') {
      const o = state.players.find((x) => x.id === e.from);
      lead += ' \u2694';
      name = VL.esc(o ? o.name : '?') + (e.slot === 2 ? '\u00b2' : '');
    } else if (e.kind === 'poison') {
      lead += ' \u2620';
    } else if (e.kind === 'tax') {
      name = VL.esc(t('ctr.taxShort', { v: '' }).trim());
    } else if (e.kind === 'ctr') {
      const p = state.players.find((x) => x.id === e.pid);
      const c = p && (p.counters || []).find((x) => x.id === e.ctrId);
      name = VL.esc(c ? c.name : '?');
    } else if (e.drain && e.by !== e.pid) { // each opponent loses: whose doing it was
      const o = state.players.find((x) => x.id === e.by);
      name = VL.esc(o ? o.name : '?');
    }
    return { lead, name, gm: e.by === 'gm' ? ` \u00b7 ${VL.esc(t('chg.gm'))}` : '' };
  },
  // The latest change shown on a player's tile: newest entry of pid, only while younger than 4 s (now = server time).
  badgeEntry(state, pid, now) {
    const list = state.recent || [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].pid === pid) return now - list[i].at <= VL.CHANGE_BADGE_MS ? list[i] : null;
    }
    return null;
  },
  // The change the player can undo now: their own newest entry (see canUndo), younger than 8 s and newer than
  // `after` (the time of the entry undone last, so older ones are not offered again). Else null.
  undoEntry(state, pid, now, after = 0) {
    const list = state.recent || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (VL.canUndo(e, pid)) return now - e.at <= VL.UNDO_BTN_MS && e.at > after ? e : null;
    }
    return null;
  },
  // The two table markers as toggle chips (class "on" = this player holds it); btn = extra attributes.
  markersHtml(state, p, btn = '') {
    const m = state.markers || {};
    const chip = (kind, icon) => `<button type="button" class="mk-chip${m[kind] === p.id ? ' on' : ''}" ${btn} data-mk="${kind}" aria-pressed="${m[kind] === p.id}">${icon} ${VL.esc(I18N.t('mk.' + kind))}</button>`;
    return `<div class="mk-row">${chip('monarch', '👑')}${chip('initiative', '🏰')}</div>`;
  },
  // Dice buttons (d6, d20, coin); `attr` is put on every button, data-roll holds the kind.
  diceHtml(attr = '') {
    const b = (k, icon) => `<button type="button" class="dice-btn" ${attr} data-roll="${k}">${icon} ${VL.esc(I18N.t('dice.' + k))}</button>`;
    return `<div class="dice-row">${b('d6', '🎲')}${b('d20', '🔷')}${b('coin', '🪙')}</div>`;
  },
  // Text of a roll: `result` (number or Heads/Tails), `by` as HTML (roller name escaped) and a one-line form.
  rollText(state, roll) {
    const result = roll.kind === 'coin' ? I18N.t('dice.' + roll.result) : String(roll.result);
    let who;
    if (roll.by === 'gm') who = I18N.t('chg.gm');
    else { const p = state.players.find((x) => x.id === roll.by); who = p ? p.name : roll.name || '?'; }
    const byHtml = I18N.t(roll.kind === 'coin' ? 'dice.byCoin' : 'dice.by', { name: VL.esc(who) });
    return { result, byHtml, line: `${byHtml}: ${result}` };
  },
  // How long a roll spins before its result shows, the same on the dashboard, the phones and the table view.
  ROLL_SPIN_MS: 1500,
  // A roll counts as "latest" on a phone until 5 s after the spin.
  ROLL_LINE_MS: 6500,
  // The faces a roll spins through.
  rollFaces(kind) {
    return kind === 'coin' ? [I18N.t('dice.heads'), I18N.t('dice.tails')] : Array.from({ length: kind === 'd6' ? 6 : 20 }, (_, i) => String(i + 1));
  },
  // The roll line of the phones and the table view at time now (server time): a random face while the
  // roll spins (not with animations off), then the result, '' once the roll is no longer the latest.
  rollLineHtml(state, roll, now) {
    if (!roll) return '';
    const age = now - roll.at;
    if (age >= VL.ROLL_LINE_MS) return '';
    const txt = VL.rollText(state, roll);
    if (age >= VL.ROLL_SPIN_MS || (state.settings && state.settings.animations === false)) return txt.line;
    const faces = VL.rollFaces(roll.kind);
    return `${txt.byHtml}: <span class="dice-spin">${VL.esc(faces[Math.floor(Math.random() * faces.length)])}</span>`;
  },
  // The event and data a counter button (countersHtml) sends.
  counterEvent(b) {
    const delta = Number(b.dataset.d);
    if (b.dataset.k === 'poison') return ['player:poison', { delta }];
    if (b.dataset.k === 'tax') return ['player:tax', { slot: Number(b.dataset.slot || 1), delta }];
    return ['player:counter', { id: b.dataset.id, delta }];
  },
  // Name field and button to add an own counter (hidden at the limit of 3).
  counterFormHtml(p, btn = '') {
    if ((p.counters || []).length >= 3) return '';
    return `<form class="ctr-form" autocomplete="off"><input type="text" class="ctr-input" maxlength="16" enterkeyhint="done" placeholder="${VL.esc(I18N.t('ctr.namePh'))}" aria-label="${VL.esc(I18N.t('ctr.namePh'))}">
      <button type="submit" class="btn ctr-add" ${btn}>${VL.esc(I18N.t('ctr.add'))}</button></form><p class="ctr-err error"></p>`;
  },
  // ---------- each opponent loses life, conceding
  // The form { n, gain, err } of the sheet, brought into range. gain = 'none' | 'once' | 'sum'.
  drainForm(form = {}) {
    const n = Number.isInteger(form.n) ? Math.min(99, Math.max(1, form.n)) : 1;
    return { n, gain: ['once', 'sum'].includes(form.gain) ? form.gain : 'none', err: form.err || '' };
  },
  // The sheet of player p (buttons: data-drn, data-drn-gain, data-drn-act).
  drainSheetHtml(state, p, form, btn = '') {
    const t = I18N.t;
    const f = VL.drainForm(form);
    const opps = VL.opponentsOf(state, p);
    const gain = { none: 0, once: f.n, sum: f.n * opps.length };
    const chips = Object.keys(gain).map((g) => `<button type="button" class="atk-chip${g === f.gain ? ' sel' : ''}" ${btn} data-drn-gain="${g}" aria-pressed="${g === f.gain}">${VL.esc(t('drn.' + g, { n: gain[g] }))}</button>`).join('');
    const label = t('drn.send', { n: f.n }) + (gain[f.gain] ? t('drn.sendGain', { n: gain[f.gain] }) : '');
    return `<h2 class="atk-title">${VL.esc(t('drn.title'))}</h2>
      <p class="drn-who">${opps.map((o) => VL.esc(o.name)).join(', ')}</p>
      ${VL.attackStepHtml(t('drn.n'), 'drn', 'n', f.n, 1, 99, btn)}
      <p class="sheet-sub">${VL.esc(t('drn.you'))}</p>
      <div class="atk-chips">${chips}</div>
      <p class="error atk-err" role="alert">${VL.esc(f.err)}</p>
      <div class="atk-actions">
        <button type="button" class="atk-btn" ${btn} data-drn-act="cancel">${VL.esc(t('dlg.cancel'))}</button>
        <button type="button" class="atk-btn" ${btn} data-drn-act="send"${opps.length ? '' : ' disabled'}>${VL.esc(label)}</button>
      </div>`;
  },
  // Applies a tap on one of the sheet's form buttons; false for Cancel and Apply (the page handles them).
  drainTap(form, d) {
    if (d.drn) form.n += Number(d.d);
    else if (d.drnGain) form.gain = d.drnGain;
    else return false;
    form.err = '';
    return true;
  },
  // Label of the concede button for VL.concedeState ('' = no button).
  concedeLabel(p, state) {
    const c = VL.concedeState(p, state);
    return c ? I18N.t(c === 'on' ? 'concede.on' : 'concede.off') : '';
  },
  // "Eliminated" or "Conceded" for a player who is out.
  outLabel(p) {
    return I18N.t(p.conceded ? 'game.conceded' : 'game.out');
  },
  // ---------- direct attack
  // Markup for the attack sheet, the attacker's open attacks and the defender's dialog, shared by the
  // phone and the table view. Buttons carry data-atk* / data-blk* attributes (plus `btn`, extra
  // attributes for the page); the page keeps the form objects and wires the events.
  ATTACK_MAX: 99,
  // Replaces el's content and puts the focus back on the button with the same data-* attributes, so a
  // stepper tapped again and again keeps the focus across updates.
  replaceKeepFocus(el, html) {
    const a = document.activeElement;
    const key = a && el.contains(a) ? [...a.attributes].filter((x) => x.name.startsWith('data-')).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('') : '';
    el.innerHTML = html;
    const again = key && el.querySelector(key);
    if (again && !again.disabled) again.focus();
  },
  // Players p may attack: everybody else who is still in, in Two-Headed Giant only players of other teams.
  attackTargets(state, p) {
    const shared = state.settings && state.settings.sharedLife;
    return state.players.filter((o) => o.id !== p.id && !(shared && p.team && o.team === p.team) && !VL.isDead(o, state));
  },
  // The attack form { to, dmg, cmd, slot, err } brought into range for p: an opponent that can still be
  // attacked (the only one is preselected), damage 1..99, commander part 0..damage, slot 2 only with two
  // commanders and a commander part.
  attackForm(state, p, form = {}) {
    const clamp = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
    const targets = VL.attackTargets(state, p);
    const to = targets.some((o) => o.id === form.to) ? form.to : targets.length === 1 ? targets[0].id : null;
    const dmg = clamp(form.dmg, 1, VL.ATTACK_MAX, 1);
    const cmd = clamp(form.cmd, 0, dmg, 0);
    return { to, dmg, cmd, slot: p.partner && cmd > 0 && form.slot === 2 ? 2 : 1, err: form.err || '' };
  },
  // Open attacks on / by a player, oldest first.
  attacksOn(state, pid) {
    return (state.attacks || []).filter((a) => a.to === pid);
  },
  attacksBy(state, pid) {
    return (state.attacks || []).filter((a) => a.from === pid);
  },
  // The block form { block, blockCmd, err } brought into range for an attack.
  blockForm(attack, form = {}) {
    const clamp = (v, hi) => (Number.isInteger(v) ? Math.min(hi, Math.max(0, v)) : 0);
    return { block: clamp(form.block, attack.dmg - attack.cmd), blockCmd: clamp(form.blockCmd, attack.cmd), err: form.err || '' };
  },
  // What confirming a block costs the defender, as the server applies it: { life, cmd }. The commander
  // part takes life too when commander damage subtracts life.
  blockLoss(state, attack, form) {
    const f = VL.blockForm(attack, form);
    const cmd = attack.cmd - f.blockCmd;
    const life = attack.dmg - attack.cmd - f.block + (state.settings.cmdAffectsLife ? cmd : 0);
    return { life, cmd };
  },
  // What an attack does to the defender without a block, for the console: ["Ben: 40 → 33 life",
  // "Commander damage from Anna: 0 → 3"] (plain text). With shared life the total is the team's.
  attackResult(state, attack) {
    const from = state.players.find((x) => x.id === attack.from);
    const d = state.players.find((x) => x.id === attack.to);
    if (!from || !d) return [];
    const loss = VL.blockLoss(state, attack, {});
    const out = [];
    if (loss.life > 0) out.push(I18N.t('atk.resLife', { name: d.name, from: d.life, to: d.life - loss.life }));
    if (loss.cmd > 0) {
      const had = VL.cmdValue(d, attack.from, attack.slot);
      out.push(I18N.t('atk.resCmd', { name: from.name, from: had, to: had + loss.cmd }));
    }
    return out;
  },
  // One line for an open attack, HTML-escaped: "⚔ Anna → Ben: 7 (3 commander)", "(3 from commander 2)" for
  // the second one; show = 'to' leaves out the attacker ("⚔ Ben: 7 …"), 'from' the defender.
  attackLine(state, attack, show = 'both') {
    const name = (id) => { const p = state.players.find((x) => x.id === id); return VL.esc(p ? p.name : '?'); };
    const who = show === 'to' ? name(attack.to) : show === 'from' ? name(attack.from) : `${name(attack.from)} → ${name(attack.to)}`;
    const cmd = attack.cmd ? ' ' + VL.esc(I18N.t(attack.slot === 2 ? 'atk.lineCmd2' : 'atk.lineCmd', { n: attack.cmd })) : '';
    return `\u2694 ${who}: ${attack.dmg}${cmd}`;
  },
  // A − / value / + row; key goes into data-<attr>, the value into data-<attr>-val.
  attackStepHtml(label, attr, key, value, min, max, btn = '') {
    const b = (d) => `<button type="button" class="cbtn" ${btn} data-${attr}="${key}" data-d="${d}"${(d < 0 ? value <= min : value >= max) ? ' disabled' : ''} aria-label="${VL.esc(label)} ${d < 0 ? '−' : '+'}1">${d < 0 ? '−' : '+'}</button>`;
    return `<div class="ctr-row atk-row"><span class="ctr-name">${VL.esc(label)}</span>${b(-1)}<span class="cmd-val" data-${attr}-val="${key}">${value}</span>${b(1)}</div>`;
  },
  // The attack sheet of player p for a form (see attackForm).
  attackSheetHtml(state, p, form, btn = '') {
    const t = I18N.t;
    const f = VL.attackForm(state, p, form);
    const chip = (sel, attrs, label, hex) => `<button type="button" class="atk-chip${sel ? ' sel' : ''}" ${btn} ${attrs} aria-pressed="${sel}"${hex ? ` style="--oc:${hex}"` : ''}>${hex ? '<i class="cmd-dot"></i>' : ''}<span class="atk-chip-name">${label}</span></button>`;
    const targets = VL.attackTargets(state, p);
    const opps = targets.length
      ? targets.map((o) => chip(o.id === f.to, `data-atk-to="${VL.esc(o.id)}"`, VL.esc(o.name), VL.colorHex(state, o.color))).join('')
      : `<p class="cmd-hint">${VL.esc(t('atk.noOpp'))}</p>`;
    const slots = p.partner && f.cmd > 0
      ? `<div class="atk-chips atk-slots">${[1, 2].map((n) => chip(f.slot === n, `data-atk-slot="${n}"`, VL.esc(t('atk.slot', { n })))).join('')}</div>` : '';
    return `<h2 class="atk-title">${VL.esc(t('atk.open'))}</h2>
      <p class="sheet-sub">${VL.esc(t('atk.opp'))}</p>
      <div class="atk-chips">${opps}</div>
      ${VL.attackStepHtml(t('atk.dmg'), 'atk', 'dmg', f.dmg, 1, VL.ATTACK_MAX, btn)}
      ${VL.attackStepHtml(t('atk.cmd'), 'atk', 'cmd', f.cmd, 0, f.dmg, btn)}
      ${slots}
      <p class="error atk-err" role="alert">${VL.esc(f.err)}</p>
      <div class="atk-actions">
        <button type="button" class="atk-btn" ${btn} data-atk-act="cancel">${VL.esc(t('dlg.cancel'))}</button>
        <button type="button" class="atk-btn" ${btn} data-atk-act="send"${f.to ? '' : ' disabled'}>${VL.esc(t('atk.send'))}</button>
      </div>`;
  },
  // The attacker's open attacks, each with Withdraw ('' when there are none).
  // When the defender asked to cancel, the row says so and has Cancel attack (withdraw) and Keep attack.
  attackOutHtml(state, p, btn = '') {
    const t = I18N.t;
    const b = (act, id, label) => `<button type="button" class="atk-btn atk-withdraw" ${btn} data-atk-act="${act}" data-id="${VL.esc(id)}">${VL.esc(label)}</button>`;
    return VL.attacksBy(state, p.id).map((a) => {
      if (!a.cancel) return `<div class="atk-out-row"><span class="atk-line">${VL.attackLine(state, a, 'to')} – ${VL.esc(t('atk.waiting'))}</span>${b('withdraw', a.id, t('atk.withdraw'))}</div>`;
      return `<div class="atk-out-row atk-asked"><span class="atk-line">${VL.attackLine(state, a, 'to')}</span><span class="atk-ask">${VL.esc(t('atk.wantsCancel'))}</span>
        <span class="atk-out-acts">${b('keep', a.id, t('atk.keep'))}${b('withdraw', a.id, t('atk.cancelAccept'))}</span></div>`;
    }).join('');
  },
  // True when a failed answer only means the attack is already gone (answered or withdrawn elsewhere):
  // `state` is the latest state, `id` the attack the request was about.
  attackGone(state, r, id) {
    return !!(r && r.error === 'err.notPossible') && !(state.attacks || []).some((a) => a.id === id);
  },
  // The defender's dialog for an attack and a block form (see blockForm). It has no dismiss: the attack is
  // answered or withdrawn. Ask to cancel (data-blk-act="cancel") needs the attacker's consent.
  // opts.undo: show "↶ Undo" (data-blk-act="undo") because the defender has an undoable change of their own,
  // for example the answer to the attack before this one.
  blockDialogHtml(state, attack, form, btn = '', opts = {}) {
    const t = I18N.t;
    const f = VL.blockForm(attack, form);
    const from = state.players.find((x) => x.id === attack.from);
    const params = { name: VL.esc(from ? from.name : '?'), dmg: attack.dmg, cmd: attack.cmd };
    const text = t(attack.cmd ? 'atk.incoming' : 'atk.incomingPlain', params);
    const normal = attack.dmg - attack.cmd;
    const loss = VL.blockLoss(state, attack, f);
    let label = t('atk.confirmNone');
    if (loss.life > 0) label = t('atk.confirm', { life: loss.life }) + (loss.cmd > 0 ? t('atk.confirmCmd', { cmd: loss.cmd }) : '');
    else if (loss.cmd > 0) label = t('atk.confirmCmdOnly', { cmd: loss.cmd });
    return `<h2 class="atk-title">${VL.esc(t('atk.open'))}</h2>
      <p class="blk-text">${text}</p>
      ${normal > 0 ? VL.attackStepHtml(t('atk.block'), 'blk', 'block', f.block, 0, normal, btn) : ''}
      ${attack.cmd > 0 ? VL.attackStepHtml(t('atk.blockCmd'), 'blk', 'blockCmd', f.blockCmd, 0, attack.cmd, btn) : ''}
      <button type="button" class="atk-btn blk-all" ${btn} data-blk-act="all"${f.block === normal && f.blockCmd === attack.cmd ? ' disabled' : ''}>${VL.esc(t('atk.blockAll'))}</button>
      <p class="error blk-err" role="alert">${VL.esc(f.err)}</p>
      <button type="button" class="atk-btn blk-confirm" ${btn} data-blk-act="confirm" data-id="${VL.esc(attack.id)}">${VL.esc(label)}</button>
      ${attack.cancel ? `<p class="blk-asked">${VL.esc(t('atk.cancelWait', { name: from ? from.name : '?' }))}</p>` : ''}
      <button type="button" class="atk-btn blk-cancel" ${btn} data-blk-act="cancel" data-id="${VL.esc(attack.id)}"${attack.cancel ? ' disabled' : ''}>${VL.esc(t('atk.askCancel'))}</button>
      ${opts.undo ? `<button type="button" class="atk-btn blk-undo" ${btn} data-blk-act="undo">${VL.esc(t('undo'))}</button>` : ''}`;
  },
  formatLabel(state) {
    const f = state.formats.find((x) => x.id === state.settings.format);
    return f && f.life ? f.name : I18N.t('fmt.custom', { life: state.settings.startingLife });
  },
};
if (typeof window !== 'undefined') window.VL = VL;
if (typeof module !== 'undefined') module.exports = VL;
