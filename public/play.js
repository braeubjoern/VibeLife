// Player page (/play) for one player per phone: join, wait in the lobby, life and commander damage,
// turns. With several players on one device /play shows the table (table.js) instead, and this page
// only joins or edits one seat (/play?seat=<id>). Messages to the server are 'player:*'.
(() => {
  const $ = (id) => document.getElementById(id);
  // Several players on this device: /play is the table (table.js).
  if (VLShared.table) return;
  const socket = io({ auth: { v: VL.clientVersion() } });
  const t = I18N.t;
  const TOKEN_KEY = VLShared.tokenKey; // each seat on a shared device has its own sign-in
  // Seat page (/play?seat=<id>): joining or editing one seat of a shared device in full size;
  // everything else happens at the table.
  const SEAT = VLShared.seat;
  const params = new URLSearchParams(location.search);
  const toTable = () => location.replace('/play');
  if (SEAT) {
    document.body.classList.add('seat-page');
    $('seatBar').classList.remove('hidden');
    $('seatBarText').textContent = t('seat.banner', { n: VLShared.seatNo });
  }
  let state = null;
  let myId = null;
  let helloDone = false;
  let editing = !!SEAT && params.get('edit') === '1';
  let selectedColor = null;
  let selectedAvatar = null;
  let avatarChoices = null; // the 16 avatars offered, the suggested one first
  let lastLife = null;
  let clockOffset = 0; // server time − local time
  let wasMyTurn = false;
  let notice = null; // { title, text }

  // A QR code from the game master (?claim=…) lets this device take over an existing seat.
  let claimCode = new URLSearchParams(location.search).get('claim');
  if (claimCode) history.replaceState(null, '', location.pathname + (SEAT ? `?seat=${encodeURIComponent(SEAT)}` : ''));

  const screens = ['connecting', 'joinScreen', 'closedScreen', 'waitScreen', 'gameScreen', 'noticeScreen', 'restoreScreen'];
  function show(id) {
    const changed = $(id).classList.contains('hidden');
    screens.forEach((s) => $(s).classList.toggle('hidden', s !== id));
    if (id !== 'gameScreen') resetAttack(); // sheet and dialog belong to the game screen
    if (changed) window.scrollTo(0, 0); // a new screen starts at the top
  }

  const me = () => state && state.players.find((p) => p.id === myId);
  const buzz = VL.buzz;

  // Keep the phone's screen on while the page is open (Wake Lock, or a silent video over plain http).
  // Players can switch it off; the choice is remembered on the device.
  const AWAKE_KEY = 'vl-keep-awake';
  function setKeepAwake(on) {
    try { localStorage.setItem(AWAKE_KEY, on ? '1' : '0'); } catch {}
    document.querySelectorAll('.awake-toggle').forEach((el) => { el.checked = on; });
    VLKeepAwake.setEnabled(on);
  }
  let keepAwakeOn = true;
  try { keepAwakeOn = localStorage.getItem(AWAKE_KEY) !== '0'; } catch {}
  document.querySelectorAll('.awake-toggle').forEach((el) => {
    el.checked = keepAwakeOn;
    el.onchange = () => setKeepAwake(el.checked);
  });
  if (!keepAwakeOn) VLKeepAwake.setEnabled(false);
  VLKeepAwake.start();

  // Shared device: add another player here, or remove this seat.
  function syncSeatButtons() {
    document.querySelectorAll('.seat-add').forEach((el) => el.classList.toggle('hidden', !!SEAT || !VLShared.canAdd()));
    // The hint "several players work best as an app" only once a phone has several players.
    document.body.classList.toggle('one-seat', VLShared.count() <= 1);
    // The version at the end of the page.
    if (state) document.querySelectorAll('.app-ver').forEach((el) => { el.textContent = `v${state.version}`; });
  }
  document.querySelectorAll('.seat-add').forEach((el) => {
    // The new player joins on their own seat page; afterwards the table shows everyone.
    el.onclick = () => { buzz(); const id = VLShared.add(); if (id) location.href = `/play?seat=${encodeURIComponent(id)}`; };
  });
  document.querySelectorAll('.seat-remove').forEach((el) => {
    el.onclick = async () => {
      if (me()) {
        // Signed in (only possible in the lobby here): leave the game, then free the seat.
        if (!(await vlConfirm(t('seat.removeQ'), { ok: t('seat.removeOk') }))) return;
        await new Promise((res) => socket.emit('player:leave', {}, res));
        forget();
      }
      VLShared.remove(SEAT);
      toTable();
    };
  });
  syncSeatButtons();

  // ---------------------------------------------------------------- connection
  socket.on('connect', () => {
    helloDone = false;
    if (claimCode) {
      const code = claimCode;
      claimCode = null;
      socket.emit('player:claim', { code }, (r) => {
        if (r.ok) {
          myId = r.id;
          localStorage.setItem(TOKEN_KEY, r.token);
          helloDone = true;
          buzz(30);
          render();
        } else {
          notice = { title: 'notice.claimFailed', text: r.error, params: r.params };
          hello();
        }
      });
    } else {
      hello();
    }
  });

  function hello() {
    const token = localStorage.getItem(TOKEN_KEY);
    socket.emit('player:hello', { token }, (r) => {
      if (r.ok) myId = r.id;
      else if (r.pending) myId = null; // keep the login until the game master has decided
      else { myId = null; localStorage.removeItem(TOKEN_KEY); }
      helloDone = true;
      render();
    });
  }
  socket.on('disconnect', () => show('connecting'));
  socket.on('state', (s) => {
    if (VL.checkVersion(s.version)) return; // server updated: reloading with fresh files
    // Session just restored or replaced: show "connecting" until the phone has logged in again.
    if (state && state.restore && !s.restore) helloDone = false;
    state = s;
    clockOffset = s.serverNow - Date.now();
    I18N.setLang(s.settings.language);
    if (s.restore) myId = null; // server restarted: keep the login, wait for the game master
    else if (myId && !me()) forget();
    render();
    syncDice();
  });
  socket.on('replaced', () => {
    forget();
    notice = { title: 'notice.replacedTitle', text: 'notice.replacedText' };
    render();
  });
  // The game master restored the old session or started a new one: log in again.
  socket.on('resession', () => { helloDone = false; hello(); });
  socket.on('kicked', () => { if (myId) forget(); render(); });

  function forget() {
    myId = null;
    editing = false;
    selectedColor = null;
    selectedAvatar = null;
    localStorage.removeItem(TOKEN_KEY);
  }

  // ---------------------------------------------------------------- render
  function render() {
    if (!state || !helloDone || !socket.connected) return show('connecting');
    syncSeatButtons();
    if (notice) {
      $('noticeTitle').textContent = t(notice.title);
      $('noticeText').textContent = t(notice.text, notice.params);
      document.documentElement.style.removeProperty('--c');
      return show('noticeScreen');
    }
    if (state.restore) {
      document.documentElement.style.removeProperty('--c');
      return show('restoreScreen');
    }
    const p = me();
    if (!p) {
      const full = state.players.length >= state.maxPlayers;
      if (state.phase !== 'lobby' || full) {
        $('closedScreen').querySelector('h1').textContent = t(full && state.phase === 'lobby' ? 'closed.full' : 'closed.running');
        return show('closedScreen');
      }
      return renderForm(null);
    }
    // A seat page is only for joining and editing: the rest happens at the table.
    if (SEAT && !(state.phase === 'lobby' && editing)) return toTable();
    syncPartnerToggles();
    if (state.phase === 'lobby') return editing ? renderForm(p) : renderWait(p);
    editing = false;
    renderGame(p);
  }

  function setTheme(hex) {
    document.documentElement.style.setProperty('--c', hex);
    document.documentElement.style.setProperty('--t', VL.textOn(hex));
    document.querySelector('meta[name=theme-color]').content = hex;
  }

  // ---------- join / edit form
  let generatedName = null; // the suggested name: the one of the selected avatar (see selectAvatar)
  function renderForm(p) {
    const wasHidden = $('joinScreen').classList.contains('hidden');
    show('joinScreen');
    document.documentElement.style.removeProperty('--c');
    $('joinTitle').textContent = t(p ? 'join.editTitle' : 'join.title');
    $('joinBtn').textContent = t(p ? 'join.save' : 'join.submit');
    $('cancelEdit').classList.toggle('hidden', !p);
    if (wasHidden) {
      $('nameInput').value = p ? p.name : $('nameInput').value || defaultName();
      if (p) generatedName = VL.avatarName(p.avatar);
      selectedColor = p ? p.color : selectedColor;
      if (p) { selectedAvatar = p.avatar; avatarChoices = null; }
    }
    $('nameInput').maxLength = state.maxName;
    updateCount();

    const taken = new Set(state.players.filter((o) => !p || o.id !== p.id).map((o) => o.color));
    if (selectedColor && taken.has(selectedColor)) selectedColor = null;
    // The first free colour is preselected, so a new player only has to tap "Join".
    if (!selectedColor) { const free = state.palette.find((c) => !taken.has(c.id)); if (free) selectedColor = free.id; }
    // The chosen colour's name next to the label.
    const selC = state.palette.find((c) => c.id === selectedColor);
    $('colorName').textContent = selC ? VL.colorName(selC) : '';
    $('palette').innerHTML = state.palette.map((c) => `
      <button type="button" class="swatch ${c.id === selectedColor ? 'sel' : ''} ${taken.has(c.id) ? 'taken' : ''}"
        data-color="${c.id}" style="background:${c.hex};color:${VL.textOn(c.hex)}" ${taken.has(c.id) ? 'disabled' : ''}
        aria-label="${VL.colorName(c)}${taken.has(c.id) ? t('taken') : ''}">${c.id === selectedColor ? '✓' : taken.has(c.id) ? '✕' : ''}</button>`).join('');
    $('palette').querySelectorAll('.swatch').forEach((b) => {
      b.onclick = () => { selectedColor = b.dataset.color; buzz(); renderForm(me()); };
    });

    // Avatars are unique like colours. 16 from the collection are offered, picked at random, the
    // suggested one (when editing: the player's own) first. They stay in place while picking, so
    // the first one can always be picked again.
    const takenAv = new Set(state.players.filter((o) => !p || o.id !== p.id).map((o) => o.avatar));
    const offered = (id) => !!avatarChoices && avatarChoices.includes(id);
    if (!selectedAvatar || (takenAv.has(selectedAvatar) && !offered(selectedAvatar))) {
      const match = VLAvatars.byName($('nameInput').value);
      selectAvatar(match && !takenAv.has(match) ? match : VL.randomAvatars(1, [...takenAv])[0]);
    }
    if (!avatarChoices) avatarChoices = [selectedAvatar, ...VL.randomAvatars(15, [...takenAv, selectedAvatar])];
    // Only an avatar that somebody else took is replaced.
    avatarChoices.forEach((id, i) => {
      if (!takenAv.has(id)) return;
      avatarChoices[i] = VL.randomAvatars(1, [...takenAv, ...avatarChoices, selectedAvatar])[0];
      if (id === selectedAvatar) selectAvatar(avatarChoices[i]);
    });
    // Selected by typing its name, but not offered yet: it takes the last place.
    if (!offered(selectedAvatar)) avatarChoices[avatarChoices.length - 1] = selectedAvatar;
    $('avatarName').textContent = VL.avatarName(selectedAvatar);
    $('avatarGrid').innerHTML = avatarChoices.map((id) => `
      <button type="button" class="av-pick ${id === selectedAvatar ? 'sel' : ''}" data-avatar="${id}"
        aria-label="${VL.esc(VL.avatarName(id))}">${VLAvatars.svg(id)}</button>`).join('');
    $('avatarGrid').querySelectorAll('.av-pick').forEach((b) => {
      b.onclick = () => { selectAvatar(b.dataset.avatar, true); buzz(); renderForm(me()); };
    });
  }

  // Selects an avatar. Without an own name (field empty, suggested name or name of the avatar so
  // far) its name goes into the field. A field just emptied for typing is only filled by a tap on
  // an avatar (`picked`), otherwise when it is left.
  function selectAvatar(id, picked = false) {
    const value = $('nameInput').value.trim();
    const match = VLAvatars.byName(value);
    const own = value && value !== generatedName && !(match && match === selectedAvatar);
    selectedAvatar = id;
    generatedName = VL.avatarName(id);
    if (own || (!value && !picked)) return;
    $('nameInput').value = generatedName;
    updateCount();
  }

  // New players start with a random name (animal and object); 🎲 picks another one. The suggestion
  // does not stand in the way: tapping the field empties it, and leaving it empty brings it back.
  // The suggested name brings its avatar along, and 🎲 also deals new avatars to choose from.
  function defaultName() {
    const others = state.players.filter((o) => !me() || o.id !== me().id);
    const pick = VL.randomPick(I18N.lang, others.map((o) => o.name), others.map((o) => o.avatar), state.maxName);
    generatedName = pick.name;
    selectedAvatar = pick.avatar;
    avatarChoices = null;
    return generatedName;
  }
  $('rerollName').onclick = () => {
    $('nameInput').value = defaultName();
    buzz();
    updateCount();
    renderForm(me());
  };
  $('nameInput').addEventListener('focus', () => {
    if (generatedName && $('nameInput').value === generatedName) {
      $('nameInput').value = '';
      updateCount();
    }
  });
  $('nameInput').addEventListener('blur', () => {
    if (generatedName && !$('nameInput').value.trim()) {
      $('nameInput').value = generatedName;
      updateCount();
    }
  });

  function updateCount() {
    const n = Array.from($('nameInput').value).length;
    $('nameCount').textContent = `${n}/${state ? state.maxName : 28}`;
  }
  $('nameInput').addEventListener('input', () => {
    updateCount();
    const match = VLAvatars.byName($('nameInput').value);
    if (match && match !== selectedAvatar && !state.players.some((o) => o.avatar === match && (!me() || o.id !== me().id))) {
      selectedAvatar = match;
      generatedName = VL.avatarName(match);
      renderForm(me());
    }
  });

  $('joinScreen').onsubmit = (e) => {
    e.preventDefault();
    const name = $('nameInput').value.trim();
    if (!name) return ($('joinError').textContent = t('err.name'));
    if (!selectedColor) return ($('joinError').textContent = t('err.color'));
    if (!selectedAvatar) return ($('joinError').textContent = t('err.avatar'));
    $('joinError').textContent = '';
    $('nameInput').blur();
    if (me()) {
      socket.emit('player:update', { name, color: selectedColor, avatar: selectedAvatar }, (r) => {
        if (r.error) return ($('joinError').textContent = I18N.err(r));
        editing = false;
        if (SEAT) return toTable();
        render();
      });
    } else {
      socket.emit('player:join', { name, color: selectedColor, avatar: selectedAvatar }, (r) => {
        if (r.error) return ($('joinError').textContent = I18N.err(r));
        myId = r.id;
        localStorage.setItem(TOKEN_KEY, r.token);
        buzz(30);
        if (SEAT) return toTable();
        render();
      });
    }
  };
  $('noticeOk').onclick = () => { notice = null; render(); };
  $('cancelEdit').onclick = () => { editing = false; $('joinError').textContent = ''; if (SEAT) return toTable(); render(); };

  // ---------- lobby wait
  function renderWait(p) {
    show('waitScreen');
    const hex = VL.colorHex(state, p.color);
    setTheme(hex);
    $('meCard').innerHTML = `<div class="me-av">${VLAvatars.svg(p.avatar)}</div><div class="me-name">${VL.esc(p.name)}</div><div class="me-sub">${t('wait.me')}</div>`;
    $('waitCount').textContent = t('wait.count', { n: state.players.length, max: state.maxPlayers });
  }
  $('editBtn').onclick = () => { editing = true; render(); };
  $('leaveBtn').onclick = async () => {
    if (!(await vlConfirm(t('wait.leaveQ'), { ok: t('wait.leave') }))) return;
    // Back to a fresh /play: the sign-up form, as on a newly scanned phone.
    socket.emit('player:leave', {}, (r) => { if (r.ok) { forget(); toTable(); } });
  };

  // ---------- game
  function renderGame(p) {
    show('gameScreen');
    const hex = VL.colorHex(state, p.color);
    setTheme(hex);
    $('gName').innerHTML = `<span class="g-av">${VL.avatarSvg(state, p)}</span><span class="g-name-text">${VL.esc(p.name)}</span>`;
    const starter = state.players.find((o) => o.id === state.startPlayerId);
    $('gStart').textContent = !starter ? '' : starter.id === p.id ? t('game.youStart') : t('game.start', { name: starter.name });
    $('gStart').classList.toggle('me', !!starter && starter.id === p.id);

    const lifeEl = $('gLife');
    lifeEl.textContent = p.life;
    if (lastLife !== null && lastLife !== p.life) {
      lifeEl.classList.remove('down', 'up');
      void lifeEl.offsetWidth;
      lifeEl.classList.add(p.life < lastLife ? 'down' : 'up');
    }
    lastLife = p.life;
    $('gDead').classList.toggle('hidden', !VL.isDead(p, state));
    $('gDead').textContent = VL.outLabel(p);

    const win = VL.winner(state);
    const iWon = !!win && win.players.some((o) => o.id === p.id);
    $('gWin').classList.toggle('hidden', !win);
    $('gWin').classList.toggle('me', iWon);
    if (win) $('gWin').textContent = iWon ? t(win.team ? 'game.winTeam' : 'game.winYou') : t('game.winOther', { name: VL.sideName(win) });
    if (win) $('gDead').classList.add('hidden');

    renderTurn(p, win);

    // Overview of everyone's life total: in turn order, else around the table, else teams together / join order.
    const teams = VL.teamsUsed(state);
    const active = win ? null : VL.activePlayer(state);
    const byId = (id) => state.players.find((o) => o.id === id);
    let order;
    if (state.turn.order.length) order = state.turn.order.map(byId).filter(Boolean);
    else if (state.table.seats.some((x) => x.pid)) order = VL.seatOrder(state.table).map((x) => byId(x.pid)).filter(Boolean);
    else order = teams ? VL.sides(state).flatMap((s) => s.players) : state.players;
    order = order.concat(state.players.filter((o) => !order.includes(o)));
    $('gOverview').innerHTML = order.map((o) => {
      const oh = VL.colorHex(state, o.color);
      const cls = ['ov-chip', o.id === p.id ? 'me' : '', VL.isDead(o, state) ? 'dead' : '', o.id === state.startPlayerId ? 'start' : '', active && active.id === o.id ? 'active' : ''].join(' ');
      return `<div class="${cls}" style="--oc:${oh};--ot:${VL.textOn(oh)}">
        <span class="ov-name">${teams && o.team ? `<b class="ov-team">T${o.team}</b>` : ''}${o.id === state.startPlayerId ? '★ ' : ''}${VL.esc(o.name)}</span>
        <span class="ov-life">${o.life}</span>
      </div>`;
    }).join('');

    $('gCmd').innerHTML = VL.cmdRowsHtml(state, p) || `<p class="cmd-hint">${t('game.noOpp')}</p>`;
    $('gCmd').querySelectorAll('.cbtn').forEach((b) => {
      b.onclick = () => { buzz(); socket.emit('player:cmd', { fromId: b.dataset.from, slot: Number(b.dataset.slot || 1), delta: Number(b.dataset.d) }); };
    });
    renderCounters(p);
    syncUndo();
    syncAttack(p);
    syncDrain(p);
    const mkHtml = VL.markersHtml(state, p);
    if ($('gMk').dataset.html !== mkHtml) { $('gMk').dataset.html = mkHtml; $('gMk').innerHTML = mkHtml; }
    const maxCmd = Math.max(0, ...VL.cmdValues(p));
    $('gCmdMax').textContent = maxCmd ? t('game.cmdMax', { n: maxCmd }) : '';
    $('gCmdMax').classList.toggle('lethal', maxCmd >= 21);
    $('gCmdHint').textContent = t(state.settings.cmdAffectsLife ? 'game.cmdHintLife' : 'game.cmdHint')
      + (state.players.some((o) => o.id !== p.id && o.partner) ? ' ' + t('game.cmdPartnerHint') : '');
  }

  // Poison, commander tax and own counters.
  function renderCounters(p) {
    const html = VL.countersHtml(state, p);
    if ($('gCtr').dataset.html !== html) { $('gCtr').dataset.html = html; $('gCtr').innerHTML = html; }
    $('ctrForm').classList.toggle('hidden', (p.counters || []).length >= 3);
  }
  $('gCtr').addEventListener('click', async (e) => {
    const del = e.target.closest('.ctr-del');
    if (del) {
      const c = (me().counters || []).find((x) => x.id === del.dataset.id);
      if (c && (await vlConfirm(t('ctr.removeQ', { name: c.name }), { ok: t('ctr.remove') }))) socket.emit('player:counterRemove', { id: c.id }, () => {});
      return;
    }
    const b = e.target.closest('.cbtn');
    if (!b) return;
    buzz();
    const [ev, data] = VL.counterEvent(b);
    socket.emit(ev, data, () => {});
  });
  // "↶ Undo" for 8 s after the player's own change; `undone` = time of the entry undone last.
  let undone = 0;
  function syncUndo() {
    const p = state && me();
    const e = p && state.phase === 'running' ? VL.undoEntry(state, p.id, Date.now() + clockOffset, undone) : null;
    $('undoBtn').classList.toggle('off', !e);
    // The block dialog covers the button: it carries its own Undo while one is possible.
    if (!!e !== blkUndo && !$('blkBox').classList.contains('hidden')) syncAttack(me());
  }
  function doUndo() {
    const e = VL.undoEntry(state, me().id, Date.now() + clockOffset, undone);
    buzz();
    socket.emit('player:undo', {}, (r) => {
      if (r && r.ok) { if (e) undone = e.at; $('undoErr').textContent = ''; } else {
        $('undoErr').textContent = I18N.err(r || {});
        setTimeout(() => { $('undoErr').textContent = ''; }, 3000);
      }
      syncUndo();
    });
  }
  $('undoBtn').onclick = doUndo;
  setInterval(syncUndo, 250);
  // Dice and coin: the sheet closes after a roll; the latest roll (anyone's) is shown for 5 s.
  const diceSheet = (on) => $('diceSheet').classList.toggle('hidden', !on);
  $('diceBtn').onclick = () => diceSheet(true);
  $('diceClose').onclick = () => diceSheet(false);
  $('diceCancel').onclick = () => diceSheet(false);
  $('diceSheet').onclick = (e) => { if (e.target === $('diceSheet')) diceSheet(false); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('diceSheet').classList.contains('hidden')) diceSheet(false); });
  $('diceBtns').addEventListener('click', (e) => {
    const b = e.target.closest('[data-roll]');
    if (!b) return;
    buzz();
    diceSheet(false);
    socket.emit('player:roll', { kind: b.dataset.roll }, (r) => {
      if (r && r.ok) return;
      $('diceErr').textContent = I18N.err(r || {});
      setTimeout(() => { $('diceErr').textContent = ''; }, 3000);
    });
  });
  function syncDice() {
    const btns = VL.diceHtml();
    if ($('diceBtns').dataset.html !== btns) { $('diceBtns').dataset.html = btns; $('diceBtns').innerHTML = btns; }
    const roll = state && state.roll;
    const html = state ? VL.rollLineHtml(state, roll, Date.now() + clockOffset) : '';
    if ($('diceResult').dataset.html !== html) { $('diceResult').dataset.html = html; $('diceResult').innerHTML = html; }
  }
  setInterval(syncDice, 100); // also the pace of the spinning faces
  $('gMk').addEventListener('click', (e) => {
    const b = e.target.closest('.mk-chip');
    if (!b) return;
    buzz();
    socket.emit('player:marker', { kind: b.dataset.mk, on: !b.classList.contains('on') }, () => {});
  });
  $('ctrForm').onsubmit = (e) => {
    e.preventDefault();
    socket.emit('player:counterAdd', { name: $('ctrName').value }, (r) => {
      $('ctrError').textContent = r && r.error ? t(r.error) : '';
      if (r && r.ok) $('ctrName').value = '';
    });
  };

  // ---------- each opponent loses life, conceding
  let drnForm = null; // the open sheet's form, null = closed
  function syncDrain(p) {
    const can = VL.concedeState(p, state) === 'on'; // still in, and the game is not decided
    $('drnBtn').classList.toggle('hidden', !can);
    if (!can) drnForm = null;
    $('drnSheet').classList.toggle('hidden', !drnForm);
    if (drnForm) { drnForm = VL.drainForm(drnForm); setHtml($('drnCard'), VL.drainSheetHtml(state, p, drnForm)); }
    const label = VL.concedeLabel(p, state);
    $('concedeBtn').classList.toggle('hidden', !label);
    $('concedeBtn').textContent = label;
  }
  const closeDrain = () => { drnForm = null; syncDrain(me()); };
  $('drnBtn').onclick = () => { buzz(); drnForm = {}; $('drnCard').dataset.html = ''; syncDrain(me()); };
  $('drnSheet').addEventListener('click', (e) => {
    if (e.target === $('drnSheet')) return closeDrain();
    const b = e.target.closest('button');
    if (!b || b.disabled || !drnForm) return;
    buzz();
    if (VL.drainTap(drnForm, b.dataset)) return syncDrain(me());
    if (b.dataset.drnAct === 'cancel') return closeDrain();
    b.disabled = true;
    socket.emit('player:drain', { n: drnForm.n, gain: drnForm.gain }, (r) => {
      if (r && r.ok) return closeDrain();
      if (drnForm) drnForm.err = I18N.err(r || { error: 'err.notPossible' });
      $('drnCard').dataset.html = '';
      syncDrain(me());
    });
  });
  $('concedeBtn').onclick = async () => {
    const on = !me().conceded;
    if (on && !(await vlConfirm(t('concede.q'), { ok: t('concede.ok') }))) return;
    socket.emit('player:concede', { on }, (r) => { if (!(r && r.ok)) showError(I18N.err(r || {})); });
  };

  // ---------- direct attack
  // The sheet (attacker) and the dialog (defender) are rebuilt from VL markup; the form objects live here.
  let atkForm = null; // the open sheet's form, null = closed
  let blkForm = { id: null }; // the dialog's form for the attack it shows
  let blkUndo = false; // the dialog shows its own Undo
  let blkBusy = false; // a confirm is on its way
  let cancelAsked = 0; // this player's attacks whose defender asks to cancel
  const attackOn = () => !!state && state.settings.directAttack && state.phase === 'running';
  // Replaces el's content when it changed and keeps the focus on the same button.
  function setHtml(el, html) {
    if (el.dataset.html === html) return;
    el.dataset.html = html;
    VL.replaceKeepFocus(el, html);
  }
  function showError(msg) {
    $('undoErr').textContent = msg;
    setTimeout(() => { $('undoErr').textContent = ''; }, 3000);
  }
  // Leaving the game screen: no sheet, no dialog (and no Tab trap from it).
  function resetAttack() {
    atkForm = null;
    drnForm = null;
    $('drnSheet').classList.add('hidden');
    blkForm = { id: null };
    blkBusy = false;
    $('atkSheet').classList.add('hidden');
    $('blkBox').classList.add('hidden');
  }
  function syncAttack(p) {
    const on = attackOn() && !!p;
    // Eliminated players and a finished game take no part (the server refuses and drops their attacks).
    const canAttack = on && !VL.winner(state) && !VL.isDead(p, state);
    $('atkBtn').classList.toggle('hidden', !canAttack);
    setHtml($('atkOut'), on ? VL.attackOutHtml(state, p) : '');
    // A new request to cancel one of this player's attacks: buzz once.
    const asked = on ? VL.attacksBy(state, p.id).filter((a) => a.cancel).length : 0;
    if (asked > cancelAsked) buzz([80, 60, 80]);
    cancelAsked = asked;
    // The sheet
    if (!canAttack) atkForm = null;
    $('atkSheet').classList.toggle('hidden', !atkForm);
    if (atkForm) { atkForm = VL.attackForm(state, p, atkForm); setHtml($('atkCard'), VL.attackSheetHtml(state, p, atkForm)); }
    // The dialog: open attacks on this player, oldest first.
    const at = on ? VL.attacksOn(state, p.id)[0] : null;
    $('blkBox').classList.toggle('hidden', !at);
    if (!at) { blkForm = { id: null }; blkBusy = false; return; }
    const fresh = blkForm.id !== at.id;
    if (fresh) { blkForm = { id: at.id }; blkBusy = false; buzz([80, 60, 80]); }
    blkForm = { ...VL.blockForm(at, blkForm), id: at.id };
    const ue = state.phase === 'running' ? VL.undoEntry(state, p.id, Date.now() + clockOffset, undone) : null;
    blkUndo = !!ue;
    setHtml($('blkCard'), VL.blockDialogHtml(state, at, blkForm, '', { undo: blkUndo }));
    $('blkCard').querySelector('.blk-confirm').disabled = blkBusy;
    if (fresh) $('blkCard').querySelector('.blk-confirm').focus();
  }
  const closeSheet = () => { atkForm = null; syncAttack(me()); };
  $('atkBtn').onclick = () => { buzz(); atkForm = {}; $('atkCard').dataset.html = ''; syncAttack(me()); };
  $('atkSheet').addEventListener('click', (e) => {
    if (e.target === $('atkSheet')) return closeSheet();
    const b = e.target.closest('button');
    if (!b || b.disabled || !atkForm) return;
    const d = b.dataset;
    buzz();
    if (d.atkTo) atkForm.to = d.atkTo;
    else if (d.atk) atkForm[d.atk] += Number(d.d);
    else if (d.atkSlot) atkForm.slot = Number(d.atkSlot);
    else if (d.atkAct === 'cancel') return closeSheet();
    else if (d.atkAct === 'send') {
      const f = atkForm;
      b.disabled = true;
      socket.emit('player:attack', { to: f.to, dmg: f.dmg, cmd: f.cmd, slot: f.slot }, (r) => {
        if (r && r.ok) return closeSheet();
        if (atkForm) atkForm.err = I18N.err(r || { error: 'err.notPossible' });
        $('atkCard').dataset.html = '';
        syncAttack(me());
      });
      return;
    }
    atkForm.err = '';
    syncAttack(me());
  });
  $('atkOut').addEventListener('click', (e) => {
    const b = e.target.closest('[data-atk-act="withdraw"], [data-atk-act="keep"]');
    if (!b) return;
    buzz();
    b.disabled = true;
    socket.emit(b.dataset.atkAct === 'keep' ? 'player:attackKeep' : 'player:attackWithdraw', { id: b.dataset.id }, (r) => {
      if (!(r && r.ok) && !VL.attackGone(state, r, b.dataset.id)) { b.disabled = false; showError(I18N.err(r || {})); }
    });
  });
  $('blkCard').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !blkForm.id) return;
    const d = b.dataset;
    buzz();
    if (d.blk) { blkForm[d.blk] += Number(d.d); blkForm.err = ''; return syncAttack(me()); }
    if (d.blkAct === 'undo') return doUndo();
    if (d.blkAct === 'all') { blkForm.block = blkForm.blockCmd = VL.ATTACK_MAX; blkForm.err = ''; syncAttack(me()); $('blkCard').querySelector('.blk-confirm').focus(); return; } // syncAttack caps both
    if (d.blkAct === 'cancel') {
      b.disabled = true;
      socket.emit('player:attackCancel', { id: blkForm.id }, (r) => {
        if (r && r.ok) return; // stays disabled: the state with the request arrives
        b.disabled = false;
        if (!VL.attackGone(state, r, d.id)) { blkForm.err = I18N.err(r || { error: 'err.notPossible' }); syncAttack(me()); }
      });
      return;
    }
    if (d.blkAct !== 'confirm') return;
    blkBusy = true;
    b.disabled = true;
    const id = blkForm.id;
    socket.emit('player:block', { id, block: blkForm.block, blockCmd: blkForm.blockCmd }, (r) => {
      if (r && r.ok) return; // stays disabled until the state without this attack arrives
      blkBusy = false;
      if (blkForm.id === id) blkForm.err = I18N.err(r || { error: 'err.notPossible' });
      syncAttack(me());
    });
  });
  document.addEventListener('keydown', (e) => {
    // The dialog has no dismiss; Tab stays inside it.
    if (!$('blkBox').classList.contains('hidden')) {
      if (e.key !== 'Tab') return;
      const btns = [...$('blkCard').querySelectorAll('button:not(:disabled)')];
      if (!btns.length) return;
      const k = btns.indexOf(document.activeElement);
      if (k === -1 || (e.shiftKey ? k === 0 : k === btns.length - 1)) {
        e.preventDefault();
        btns[e.shiftKey ? btns.length - 1 : 0].focus();
      }
      return;
    }
    if (e.key === 'Escape' && atkForm) closeSheet();
    if (e.key === 'Escape' && drnForm) closeDrain();
  });

  // "I play two commanders": in the lobby and during the game.
  function syncPartnerToggles() {
    const p = me();
    document.querySelectorAll('.partner-toggle').forEach((el) => { el.checked = !!(p && p.partner); });
  }
  document.querySelectorAll('.partner-toggle').forEach((el) => {
    el.onchange = () => { buzz(); socket.emit('player:partner', { on: el.checked }, () => {}); };
  });

  // ---------- turns
  function renderTurn(p, win) {
    const tn = state.turn;
    const panel = $('gTurn');
    const box = $('confirmBox');
    const on = !win && tn && tn.status !== 'off';
    panel.classList.toggle('hidden', !on);
    box.classList.add('hidden');
    panel.classList.remove('mine');
    if (!on) { wasMyTurn = false; return; }
    const name = (id) => { const o = state.players.find((x) => x.id === id); return o ? VL.esc(o.name) : '?'; };

    if (tn.status === 'seating') {
      panel.innerHTML = `<div class="t-msg">${t('pturn.seating')}</div>`;
    } else if (tn.status === 'confirm') {
      const k = tn.order.indexOf(p.id);
      if (k === tn.confirmed) {
        box.classList.remove('hidden');
        $('confirmText').innerHTML = k === 0 ? t('pturn.first') : t('pturn.after', { name: name(tn.order[k - 1]) });
        $('confirmOrder').innerHTML = tn.order.map((id) => `<li class="${id === p.id ? 'me' : ''}">${name(id)}</li>`).join('');
        panel.innerHTML = `<div class="t-msg">${t('pturn.pleaseConfirm')}</div>`;
      } else {
        panel.innerHTML = `<div class="t-msg">${k >= 0 && k < tn.confirmed ? t('pturn.confirmed') : ''}${t('pturn.waitFor', { name: name(tn.order[tn.confirmed]), i: tn.confirmed + 1, n: tn.order.length })}</div>`;
      }
    } else if (tn.status === 'running') {
      const mine = tn.order[tn.active] === p.id;
      panel.classList.toggle('mine', mine);
      const combat = VL.inCombat(state);
      // With the turn timer: the active player pauses it for the combat phase.
      const combatBtn = state.settings.turnTimer > 0
        ? `<button id="combatBtn" class="btn combat-btn${combat ? ' on' : ''}">${t(combat ? 'pturn.combatEnd' : 'pturn.combat')}</button>` : '';
      if (mine) {
        panel.innerHTML = `<div class="t-row"><span class="t-label">${t('pturn.mine', { n: tn.number })}</span><span class="t-timer" data-turn-timer></span></div>
          <div class="t-btns">${combatBtn}<button id="endTurn" class="btn primary end-btn">${t('pturn.end')}</button></div>`;
        if (combatBtn) $('combatBtn').onclick = () => { buzz(20); socket.emit('player:combat', { on: !combat }, () => {}); };
        $('endTurn').onclick = () => {
          $('endTurn').disabled = true;
          buzz(25);
          socket.emit('player:endTurn', {}, () => {});
        };
      } else {
        // How many turns until it's mine (skipping players who are out).
        let wait = 0;
        for (let k = 1; k < tn.order.length; k++) {
          const o = state.players.find((x) => x.id === tn.order[(tn.active + k) % tn.order.length]);
          if (!o) continue;
          if (o.id === p.id) { wait += 1; break; }
          if (!VL.isDead(o, state)) wait += 1;
        }
        const dead = VL.isDead(p, state);
        panel.innerHTML = `<div class="t-row"><span class="t-label">${t('pturn.other', { name: name(tn.order[tn.active]) })}</span><span class="t-timer" data-turn-timer></span></div>
          ${combat ? `<div class="t-combat">${t('turn.combat')}</div>` : ''}
          ${dead ? '' : `<div class="t-sub">${wait === 1 ? t('pturn.next') : t('pturn.inN', { n: wait })}</div>`}`;
      }
      if (mine && !wasMyTurn) buzz([120, 80, 120]);
      wasMyTurn = mine;
    }
    VL.tickTimers(state, clockOffset);
  }
  setInterval(() => state && VL.tickTimers(state, clockOffset), 250);
  $('confirmYes').onclick = () => { buzz(20); socket.emit('player:confirmOrder', { ok: true }, () => {}); };
  $('confirmNo').onclick = async () => {
    if (await vlConfirm(t('confirm.noQ'), { ok: t('confirm.noOk'), danger: false })) socket.emit('player:confirmOrder', { ok: false }, () => {});
  };

  document.querySelectorAll('.lbtn').forEach((b) => {
    b.onclick = () => { buzz(); socket.emit('player:life', { delta: Number(b.dataset.d) }); };
  });

})();
