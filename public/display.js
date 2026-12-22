// Dashboard (/dash, the TV) and game master console (/admin); / is the dashboard with a link to the console.
// Renders the state the server pushes over Socket.IO; console actions are 'admin:*' messages,
// answered only after the PIN login.
(() => {
  const $ = (id) => document.getElementById(id);
  // /dash = dashboard (display only), /admin = game master console (laptop), / = dashboard with a link to the console
  const MODE = /^\/dash\b/.test(location.pathname) ? 'dash' : /^\/admin\b/.test(location.pathname) ? 'admin' : 'main';
  document.body.classList.add('mode-' + MODE);
  // The about page leads back here.
  document.querySelectorAll('.about-link').forEach((a) => { a.href = '/about?from=' + location.pathname; });
  const t = I18N.t;
  const setTitle = () => { document.title = t(MODE === 'admin' ? 'title.admin' : 'title.dash'); };
  setTitle();
  const socket = io({ auth: { v: VL.clientVersion() } });
  let state = null;
  let lastRound = null;
  let drawing = false;
  let clockOffset = 0; // server time − local time, for the turn timer

  // ---------------------------------------------------------------- QR
  // Addresses are links: a click opens the page in a new tab (e.g. to test it on this computer).
  // Not in the Android TV app, which adds VibeLifeTV/<version> to its user agent: there they are plain text.
  const TV_APP = /\bVibeLifeTV\//.test(navigator.userAgent);
  function link(el, url) {
    if (TV_APP) { el.textContent = url; return; }
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = url;
    el.replaceChildren(a);
  }
  async function loadQr() {
    try {
      const r = await fetch('/api/join-info');
      const info = await r.json();
      $('qr').innerHTML = info.svg;
      link($('joinUrl'), info.url);
      $('consoleQr').innerHTML = info.svg;
      link($('consoleJoinUrl'), info.url);
      // Firewall hint with the port the phones actually use.
      $('fwHint').dataset.i18nParams = JSON.stringify({ port: new URL(info.url).port || (info.url.startsWith('https:') ? '443' : '80') });
      I18N.apply($('fwHint').parentElement);
      link($('dashUrl'), info.dashUrl);
      // The local name (vibelife.local) as a second address to type in.
      for (const id of ['localUrl', 'consoleLocalUrl']) {
        $(id).classList.toggle('hidden', !info.localUrl);
        if (info.localUrl) link($(id).lastElementChild, info.localUrl);
      }
    } catch (e) {
      $('joinUrl').textContent = t('qr.failed');
    }
  }
  loadQr();
  // The addresses change: the server's mDNS name is ready a moment after the start, the own address is set in the console.
  let addresses = null;

  // ---------------------------------------------------------------- state
  socket.on('connect', () => {
    $('status').textContent = '';
    lastRollId = null; // a roll made while offline is not replayed
    if (MODE !== 'admin') socket.emit('display:hello');
  });
  socket.on('disconnect', () => { $('status').textContent = t('status.disconnected'); });

  socket.on('state', (s) => {
    if (VL.checkVersion(s.version)) return; // server updated: reloading with fresh files
    const prevRound = lastRound;
    state = s;
    $('appVersion').textContent = s.version ? `v${s.version}` : '';
    const adr = `${s.localHost || ''} ${s.ownAddress || ''}`;
    if (adr !== addresses) { addresses = adr; loadQr(); }
    clockOffset = s.serverNow - Date.now();
    lastRound = s.round;
    if (I18N.setLang(s.settings.language)) { setTitle(); $('board').innerHTML = ''; } // rebuild everything in the new language
    render();
    if (MODE !== 'admin') rollSeen(s.roll);
    if (MODE !== 'admin' && prevRound !== null && s.round !== prevRound && s.phase === 'running' && s.startPlayerId) playDraw();
  });

  function render() {
    const running = state.phase === 'running';
    $('formatName').textContent = VL.formatLabel(state);
    $('turnInfo').innerHTML = turnInfoHtml();
    $('lobby').classList.toggle('hidden', running);
    $('board').classList.toggle('hidden', !running);
    if (MODE !== 'admin') {
      if (running) renderBoard();
      else { clearGameOverlays(); renderLobby(); }
    }
    if (MODE === 'admin') consoleUi.render();
  }

  // Avatar with a green (connected) or red (not connected) frame.
  const avatar = (p, cls = '') =>
    `<span class="av ${cls} ${p.connected ? 'on' : 'off'}" title="${t(p.connected ? 'av.on' : 'av.off')}">${VL.avatarSvg(state, p)}</span>`;

  // ---------------------------------------------------------------- turn info (top bar)
  function turnInfoHtml() {
    const tn = state.turn;
    if (state.phase !== 'running' || !tn || tn.status === 'off' || VL.winner(state)) return '';
    if (tn.status === 'seating') return t('turn.seating');
    if (tn.status === 'confirm') {
      const p = VL.confirmPlayer(state);
      return t('turn.confirm', { name: VL.esc(p ? p.name : '–'), i: tn.confirmed + 1, n: tn.order.length });
    }
    const p = VL.activePlayer(state);
    return t('turn.now', { n: tn.number, name: VL.esc(p ? p.name : '–') }) + '<span class="tt" data-turn-timer></span>'
      + (VL.inCombat(state) ? ` <span class="tt-combat">${t('turn.combat')}</span>` : '');
  }
  setInterval(() => VL.tickTimers(state, clockOffset), 250);
  // The change badge on a tile goes away 4 s after the change (a new state brings the next one).
  setInterval(() => {
    const now = Date.now() + clockOffset;
    // the open-attack badge (.tile-atk) has no data-at and stays until the attack is answered
    document.querySelectorAll('.tile-chg:not(.tile-atk)').forEach((el) => { if (now - Number(el.dataset.at) > VL.CHANGE_BADGE_MS) el.remove(); });
  }, 250);

  // Back in the lobby (reset, "Back to lobby"): nothing of the last game may stay on screen.
  function clearGameOverlays() {
    renderWinner(null);
    stopDraw();
    rollRun += 1;
    $('rollOv').classList.add('hidden');
    $('fx').innerHTML = '';
    $('board').innerHTML = ''; // next game starts without "life changed" comparisons
  }

  // ---------------------------------------------------------------- lobby
  function renderLobby() {
    $('lobbyHint').textContent = t(state.restore ? 'lobby.restore' : 'lobby.wait');
    $('lobbyHint').classList.toggle('restore', !!state.restore);
    $('lobbyCount').textContent = `${state.players.length} / ${state.maxPlayers}`;
    const items = state.players.map((p) => {
      const hex = VL.colorHex(state, p.color);
      return `<li style="--c:${hex};--t:${VL.textOn(hex)}">
        ${avatar(p)}
        <span class="name">${VL.esc(p.name)}</span>
        ${p.team ? `<span class="lteam">${t('team', { n: p.team })}</span>` : ''}
      </li>`;
    });
    for (let i = state.players.length; i < state.maxPlayers; i++) items.push(`<li class="empty">${t('lobby.free')}</li>`);
    $('lobbyList').innerHTML = items.join('');
  }

  // ---------------------------------------------------------------- board
  // Column count that gives the largest tiles (a bit wider than tall) for n tiles in a w×h box.
  function bestCols(n, w, h) {
    let best = 1, bestScore = 0;
    for (let c = 1; c <= n; c++) {
      const score = Math.min(w / c / 1.4, h / Math.ceil(n / c));
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
  // Font size for browsers without container query units (older smart-TV browsers).
  const fallbackFs = (w, h, cols, rows) => Math.round(Math.min(h / rows * 0.42, w / cols * 0.36)) + 'px';

  // Grid cell for every player so the tiles follow the seating around the table:
  // seated players go to the cells closest to their seat, everybody else fills up in join order.
  let placeCache = { key: null, map: null };
  function tablePlacement(cols, rows) {
    const ids = new Set(state.players.map((p) => p.id));
    const seated = state.table.seats.filter((x) => x.pid && ids.has(x.pid));
    if (!seated.length) return null;
    const key = JSON.stringify([cols, rows, seated.map((x) => [x.pid, x.x, x.y]), [...ids]]);
    if (placeCache.key === key) return placeCache.map;
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ r, c, x: (c + 0.5) / cols, y: (r + 0.5) / rows });
    // At most 8 players and 8 cells: trying every assignment is cheap.
    let best = null, bestCost = Infinity;
    const used = cells.map(() => false), pick = [];
    (function dfs(i, cost) {
      if (cost >= bestCost) return;
      if (i === seated.length) { bestCost = cost; best = pick.slice(); return; }
      for (let k = 0; k < cells.length; k++) {
        if (used[k]) continue;
        used[k] = true; pick[i] = k;
        dfs(i + 1, cost + (cells[k].x - seated[i].x) ** 2 + (cells[k].y - seated[i].y) ** 2);
        used[k] = false;
      }
    })(0, 0);
    const map = {};
    seated.forEach((x, i) => { map[x.pid] = cells[best[i]]; });
    const free = cells.filter((_, k) => !best.includes(k));
    state.players.forEach((p) => { if (!map[p.id]) map[p.id] = free.shift(); });
    placeCache = { key, map };
    return map;
  }

  // Poison and own counters as chips next to the commander damage, only when above 0.
  function extraChips(p) {
    let html = '';
    if (p.poison) {
      const lethal = VL.poisonLethal(p, state);
      html += `<div class="cmd has poison ${lethal ? 'lethal' : ''}" title="${t('ctr.poison')}"><span class="cmd-name">☠</span><b>${p.poison}</b></div>`;
    }
    for (const c of p.counters || []) {
      if (c.value) html += `<div class="cmd has ctr"><span class="cmd-name">${VL.esc(c.name)}</span><b>${c.value}</b></div>`;
    }
    return html;
  }

  function renderBoard() {
    const board = $('board');
    const W = board.clientWidth || innerWidth;
    const H = board.clientHeight || innerHeight - 70;
    const win = VL.winner(state);
    const winIds = new Set(win ? win.players.map((p) => p.id) : []);
    const active = win ? null : VL.activePlayer(state);
    let place = null; // player id -> grid cell

    // Keep existing tiles so the life change animation can compare values.
    const prev = {};
    board.querySelectorAll('.tile').forEach((t) => { prev[t.dataset.id] = Number(t.dataset.life); });

    const hits = []; // [playerId, lifeChange]
    const tile = (p) => {
      const hex = VL.colorHex(state, p.color);
      const dead = VL.isDead(p, state);
      const isStart = p.id === state.startPlayerId;
      const others = state.players.filter((o) => o.id !== p.id);
      // Opponent with two commanders: both values in the same chip ("3·5").
      const cmd = others.map((o) => {
        const v1 = VL.cmdValue(p, o.id, 1);
        const v2 = o.partner ? VL.cmdValue(p, o.id, 2) : 0;
        const oh = VL.colorHex(state, o.color);
        const vals = o.partner ? `<b class="${v1 >= 21 ? 'lethal-v' : ''}">${v1}</b><i class="cmd-sep">·</i><b class="${v2 >= 21 ? 'lethal-v' : ''}">${v2}</b>` : `<b>${v1}</b>`;
        return `<div class="cmd ${v1 || v2 ? 'has' : ''} ${v1 >= 21 || v2 >= 21 ? 'lethal' : ''}" title="${t(o.partner ? 'tile.cmdFrom2' : 'tile.cmdFrom', { name: VL.esc(o.name) })}">
          <span class="dot" style="background:${oh}"></span><span class="cmd-name">${VL.esc(o.name)}</span>${vals}
        </div>`;
      }).join('') + extraChips(p);
      // One pill per marker the player holds (Monarch, Initiative), styled like the Starting player pill.
      const markerPills = (pid) => {
        const m = state.markers || {};
        const pill = (kind, icon) => m[kind] === pid ? `<span class="badge tile-mk" title="${t('mk.' + kind)}" aria-label="${t('mk.' + kind)}">${icon}<span class="mk-l">${t('mk.' + kind)}</span></span>` : '';
        return pill('monarch', '👑') + pill('initiative', '🏰');
      };
      // Last change of a player, only while it is young. Only the name may be cut when the tile is narrow; the full text is the title.
      // An open direct attack on the player replaces it: sword, the attacker's avatar and the damage, below it the commander part and how many more wait.
      const attackBadge = (pid) => {
        const list = VL.attacksOn(state, pid);
        if (!list.length) return '';
        const a = list[0];
        const from = state.players.find((x) => x.id === a.from);
        const n = list.length - 1;
        // Narrow tiles hide the words (.atk-w); the title has the full text with all names.
        const cmd = a.cmd ? `<span class="atk-c">\u{1F396} ${a.cmd}<span class="atk-w"> Cmd</span></span>` : '';
        const more = n ? `<span class="atk-n"><span class="atk-w">${t(n === 1 ? 'tile.atkMore1' : 'tile.atkMore', { n })}</span><span class="atk-s">+${n}</span></span>` : '';
        const title = list.map((x) => VL.attackLine(state, x, 'from')).join('; ');
        return `<span class="tile-chg tile-atk" title="${title.replace(/"/g, '&quot;')}"><span class="atk-top"><span class="atk-i">\u2694</span>${from ? avatar(from, 'atk-av') : ''}<b class="atk-v">${a.dmg}</b></span>${cmd || more ? `<span class="atk-sub">${cmd}${more}</span>` : ''}</span>`;
      };
      const changeBadge = (pid) => {
        const atk = attackBadge(pid);
        if (atk) return atk;
        const e = VL.badgeEntry(state, pid, Date.now() + clockOffset);
        if (!e) return '';
        const { lead, name, gm } = VL.changeParts(state, e);
        return `<span class="tile-chg${gm ? ' by-gm' : ''}" data-at="${e.at}" title="${VL.changeLabel(state, e)}">${lead}${name ? `<span class="chg-n"> ${name}</span>` : ''}${gm ? `<span class="chg-gm">${gm}</span>` : ''}</span>`;
      };
      const tax = p.tax || [0, 0];
      const taxText = p.partner ? (tax[0] || tax[1] ? `${tax[0]} · ${tax[1]}` : '') : tax[0] ? String(tax[0]) : '';
      let flash = '';
      if (prev[p.id] !== undefined && prev[p.id] !== p.life) flash = p.life < prev[p.id] ? 'down' : 'up';
      if (flash) hits.push([p.id, p.life - prev[p.id]]);
      const isActive = active && active.id === p.id;
      const cell = place && place[p.id];
      const pos = cell ? `grid-row:${cell.r + 1};grid-column:${cell.c + 1};` : '';
      return `<div class="tile ${dead ? 'dead' : ''} ${winIds.has(p.id) ? 'won' : ''} ${isActive ? 'active' : ''} ${flash}" data-id="${p.id}" data-life="${p.life}" style="${pos}--ld:${String(p.life).length};--c:${hex};--t:${VL.textOn(hex)}">
        <div class="tile-head">
          ${avatar(p, 'tile-av')}
          <span class="tile-name">${VL.esc(p.name)}</span>
          ${markerPills(p.id)}
          ${taxText ? `<span class="tile-tax" title="${t('ctr.tax')}">${t('ctr.taxShort', { v: taxText })}</span>` : ''}
          ${isActive ? `<span class="badge turn">${VL.inCombat(state) ? '⚔' : t('tile.turn')} <span data-turn-timer></span></span>` : ''}
          ${isStart && !isActive ? `<span class="badge">${t('tile.start')}</span>` : ''}
        </div>
        <div class="life">${p.life}</div>
        ${changeBadge(p.id)}
        ${cmd ? `<div class="cmds">${cmd}</div>` : ''}
        ${dead ? `<div class="dead-label">${VL.outLabel(p)}</div>` : ''}
      </div>`;
    };

    const grouped = VL.teamsUsed(state);
    board.classList.toggle('grouped', grouped);
    if (!grouped) {
      const n = state.players.length;
      const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4;
      const rows = Math.ceil(n / cols) || 1;
      board.style.setProperty('--cols', cols);
      board.style.setProperty('--rows', rows);
      board.style.setProperty('--fs', fallbackFs(W, H, cols, rows));
      place = tablePlacement(cols, rows);
      board.innerHTML = state.players.map(tile).join('');
    } else {
      // One framed box per team; players without a team get their own unframed box.
      const sides = VL.sides(state);
      const gc = bestCols(sides.length, W, H);
      const gr = Math.ceil(sides.length / gc);
      board.style.setProperty('--cols', gc);
      board.style.setProperty('--rows', gr);
      const cw = W / gc, ch = H / gr;
      board.innerHTML = sides.map((sd) => {
        const n = sd.players.length;
        const ih = ch - (sd.team ? 50 : 0);
        const c = bestCols(n, cw, ih);
        const r = Math.ceil(n / c);
        const out = sd.players.every((p) => VL.isDead(p, state));
        const won = win && sd.players.includes(win.players[0]);
        return `<div class="side ${sd.team ? 'team' : 'solo'} ${out ? 'out' : ''} ${won ? 'won' : ''}" style="--cols:${c};--rows:${r};--fs:${fallbackFs(cw, ih, c, r)}">
          ${sd.team ? `<div class="side-label">${t('team', { n: sd.team })}${state.settings.sharedLife ? t('side.shared', { life: sd.players[0].life }) : ''}${out ? t('side.out') : ''}</div>` : ''}
          <div class="side-tiles">${sd.players.map(tile).join('')}</div>
        </div>`;
      }).join('');
    }

    if (state.settings.animations !== false) {
      hits.forEach(([id, change]) => {
        const el = board.querySelector(`.tile[data-id="${id}"]`);
        if (el) VLFx.lifeChanged(el, id, change);
      });
    }
    renderWinner(win);
    VL.tickTimers(state, clockOffset);
  }

  // ---------------------------------------------------------------- winner
  let shownWinner = null; // key of the winner currently on screen, so it animates only once
  let shownRecap = null; // its HTML, so other updates do not draw the lines again
  function renderWinner(win) {
    const ov = $('winner');
    const key = win ? (win.team ? 't' + win.team : 'p' + win.players[0].id) : null;
    if (!key || MODE === 'admin') { ov.classList.add('hidden'); shownWinner = null; return; }
    const chip = (p) => {
      const hex = VL.colorHex(state, p.color);
      return `<span class="win-chip" style="--c:${hex}"><span class="win-av">${VL.avatarSvg(state, p)}</span>${VL.esc(p.name)}</span>`;
    };
    $('winName').innerHTML = win.team
      ? `<div class="win-team">${t('team', { n: win.team })}</div><div class="win-members">${win.players.map(chip).join('')}</div>`
      : chip(win.players[0]);
    ov.classList.toggle('has-recap', !!state.recap);
    const recap = VLRecap.html(state);
    if (recap !== shownRecap) { $('winRecap').innerHTML = recap; shownRecap = recap; }
    if (shownWinner !== key) {
      ov.classList.remove('hidden', 'pop');
      void ov.offsetWidth;
      ov.classList.add('pop');
      shownWinner = key;
    }
  }

  // ---------------------------------------------------------------- start-player draw
  let drawRun = 0; // bumped to cancel a running draw animation
  function stopDraw() {
    drawRun += 1;
    drawing = false;
    pendingRoll = null;
    $('draw').classList.add('hidden');
  }
  function playDraw() {
    if (drawing) return;
    drawing = true;
    rollRun += 1;
    $('rollOv').classList.add('hidden');
    const run = ++drawRun;
    const ov = $('draw');
    const nameEl = $('drawName');
    const players = state.players.slice();
    const winner = players.find((p) => p.id === state.startPlayerId);
    if (!winner) { drawing = false; return; }
    ov.classList.remove('hidden', 'done');
    ov.querySelector('.draw-label').textContent = t('draw.who');
    let i = Math.floor(Math.random() * players.length);
    let delay = 60;
    const show = (p) => {
      const hex = VL.colorHex(state, p.color);
      nameEl.textContent = p.name;
      nameEl.style.setProperty('--c', hex);
    };
    const step = () => {
      if (run !== drawRun) return;
      if (delay > 380 && players[i % players.length].id === winner.id) {
        show(winner);
        ov.classList.add('done');
        ov.querySelector('.draw-label').textContent = t('draw.starts');
        setTimeout(() => { if (run === drawRun) {
          ov.classList.add('hidden');
          drawing = false;
          if (pendingRoll) {
            const r = pendingRoll;
            pendingRoll = null;
            if (Date.now() + clockOffset - r.at <= 5000) playRoll(r); // not a stale one
          }
        } }, 3200);
        return;
      }
      i++;
      show(players[i % players.length]);
      delay = players.length > 1 ? Math.min(450, delay * 1.13) : delay * 3;
      setTimeout(step, delay);
    };
    step();
  }

  // ---------------------------------------------------------------- dice and coin
  // A roll is animated once, when its id is newer than the last one this page has seen. The first state
  // after a (re)load only remembers the id. A newer roll replaces the running one. The start-player draw
  // wins: a roll that arrives while it runs is only remembered. A roll older than 5 s (a restored
  // session) is not animated either.
  let lastRollId = null;
  let rollRun = 0;
  let pendingRoll = null;
  function rollSeen(roll) {
    const id = roll ? roll.id : 0;
    if (lastRollId === null) { lastRollId = id; return; }
    if (!roll || id <= lastRollId) { if (id < lastRollId) lastRollId = id; return; } // id lower: new session
    lastRollId = id;
    if (Date.now() + clockOffset - roll.at > 5000) return; // an old roll, e.g. from a restored session
    if (drawing) pendingRoll = roll; // shown right after the draw
    else playRoll(roll);
  }
  function playRoll(roll) {
    const run = ++rollRun;
    const ov = $('rollOv');
    const resEl = $('rollResult');
    const byEl = $('rollBy');
    const txt = VL.rollText(state, roll);
    const done = () => {
      resEl.textContent = txt.result;
      byEl.innerHTML = txt.byHtml;
      ov.classList.add('done');
      setTimeout(() => { if (run === rollRun) ov.classList.add('hidden'); }, 3000);
    };
    ov.classList.remove('hidden', 'done');
    if (state.settings.animations === false) { done(); return; }
    byEl.textContent = '';
    const faces = VL.rollFaces(roll.kind);
    const t0 = Date.now();
    const spin = () => {
      if (run !== rollRun) return;
      if (Date.now() - t0 >= VL.ROLL_SPIN_MS) { done(); return; }
      resEl.textContent = faces[Math.floor(Math.random() * faces.length)];
      setTimeout(spin, 70 + (Date.now() - t0) / 8);
    };
    spin();
  }

  // ---------------------------------------------------------------- dashboard extras
  $('fsBtn').onclick = () => {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (el.requestFullscreen || el.webkitRequestFullscreen) (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
  };
  // The Android TV app shows the dashboard full screen anyway; instead it gets a reload button,
  // which keeps the focus (nothing else to select on the TV), so OK on the remote reloads.
  if (TV_APP) {
    document.body.classList.add('tv-app'); // lighter effects for the weak GPUs of TV boxes (display.css)
    $('fsBtn').style.display = 'none';
    const reload = $('reloadBtn');
    reload.classList.remove('hidden');
    reload.onclick = () => location.reload();
    reload.focus();
  }
  if (MODE === 'dash') {
    // Hide the mouse pointer and the fullscreen button when nobody is touching the dashboard.
    let idleTimer;
    const wake = () => {
      document.body.classList.remove('idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
    };
    ['mousemove', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, wake));
    wake();
    // Keep the screen on (Wake Lock, or a silent video over plain http).
    VLKeepAwake.start();
    window.addEventListener('resize', () => state && state.phase === 'running' && renderBoard());
  }

  // ---------------------------------------------------------------- console (console.js)
  const consoleUi = VLConsole.init({
    $, t, MODE, socket, avatar,
    get state() { return state; },
    get clockOffset() { return clockOffset; },
  });
})();
