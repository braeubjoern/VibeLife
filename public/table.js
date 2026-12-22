// The table: several players on one phone or tablet, one panel per seat (2 halves, 3 or 4 quarters).
//
// Every seat has its own connection and sign-in token, so the server sees ordinary players.
// Joining and editing happen on the seat page (/play?seat=<id>) in full size; the table shows the
// lobby and the game. Each panel turns around on its own (⟲) for a player sitting opposite.
(() => {
  if (!VLShared.table) return;
  const $ = (id) => document.getElementById(id);
  const t = I18N.t;
  const esc = VL.esc;
  const enc = encodeURIComponent;

  // A reconnect code (?claim=…) opened here goes to a new seat.
  const claim = new URLSearchParams(location.search).get('claim');
  if (claim) {
    const id = VLShared.add();
    if (id) { location.replace(`/play?seat=${enc(id)}&claim=${enc(claim)}`); return; }
    history.replaceState(null, '', '/play');
  }

  document.querySelectorAll('body > .screen').forEach((el) => el.classList.add('hidden'));
  document.body.classList.add('table-mode');
  const root = $('table');
  root.classList.remove('hidden');
  const ids = VLShared.seats();
  root.dataset.n = String(ids.length);

  let state = null;
  let clockOffset = 0; // server time − local time
  const buzz = VL.buzz;
  try { if (localStorage.getItem('vl-keep-awake') === '0') VLKeepAwake.setEnabled(false); } catch {}
  VLKeepAwake.start();

  // ---------------------------------------------------------------- seats
  const seats = ids.map((id, i) => {
    const el = document.createElement('section');
    el.className = 'seat tinted';
    el.dataset.seat = id;
    setRot(el, i, VLShared.rotated(id));
    el.innerHTML = `<div class="seat-in">
        <div class="seat-body"></div>
        <div class="seat-ov hidden"></div>
        <button class="seat-flip" type="button" data-act="flip" aria-label="${esc(t('seat.flip'))}">⟲</button>
      </div>`;
    root.appendChild(el);
    const s = {
      id, no: i + 1, el,
      body: el.querySelector('.seat-body'),
      ov: el.querySelector('.seat-ov'),
      tokenKey: VLShared.tokenFor(id),
      socket: io({ forceNew: true, auth: { v: VL.clientVersion() } }),
      myId: null, helloDone: false, restore: false,
      mode: '', lastLife: null, wasMyTurn: false,
      cmdOpen: false, ask: null, notice: null,
      // Direct attack: the open sheet's form (null = closed), the dialog's form and attack, a confirm on its way.
      atkForm: null, blkForm: { id: null }, blkAttack: null, blkBusy: false, blkFresh: false,
    };
    wire(s);
    return s;
  });
  const seatOf = (el) => seats.find((s) => s.el === el);

  // ⟲ sits in the panel's outer corner, away from the bar in the middle of the screen.
  // In a turned panel the corner is taken from the other side, so it still ends up outside.
  function setRot(el, i, rot) {
    const outer = { 2: ['tr', 'tr'], 3: ['tr', 'bl', 'br'], 4: ['tl', 'tr', 'bl', 'br'] }[ids.length][i];
    el.classList.toggle('rot', rot);
    el.dataset.corner = rot ? { tl: 'br', tr: 'bl', bl: 'tr', br: 'tl' }[outer] : outer;
  }
  const me = (s) => state && s.myId && state.players.find((p) => p.id === s.myId);

  function wire(s) {
    const so = s.socket;
    so.on('connect', () => {
      s.helloDone = false;
      hello(s);
    });
    so.on('disconnect', () => render(s));
    so.on('state', (st) => {
      if (VL.checkVersion(st.version)) return; // server updated: reloading with fresh files
      // Session just restored or replaced: "connecting" until this seat has logged in again.
      if (s.restore && !st.restore) s.helloDone = false;
      s.restore = !!st.restore;
      state = st;
      clockOffset = st.serverNow - Date.now();
      I18N.setLang(st.settings.language);
      if (st.restore) s.myId = null; // server restarted: keep the login, wait for the game master
      else if (s.myId && !st.players.some((p) => p.id === s.myId)) forget(s);
      renderAll();
    });
    so.on('replaced', () => {
      forget(s);
      s.notice = { title: 'notice.replacedTitle', text: 'notice.replacedText' };
      render(s);
    });
    so.on('resession', () => { s.helloDone = false; hello(s); });
    so.on('kicked', () => { if (s.myId) forget(s); render(s); });
  }

  function hello(s) {
    let token = null;
    try { token = localStorage.getItem(s.tokenKey); } catch {}
    s.socket.emit('player:hello', { token }, (r) => {
      if (r.ok) s.myId = r.id;
      else if (r.pending) s.myId = null; // keep the login until the game master has decided
      else { s.myId = null; try { localStorage.removeItem(s.tokenKey); } catch {} }
      s.helloDone = true;
      renderAll();
    });
  }

  function forget(s) {
    s.myId = null;
    s.cmdOpen = false;
    resetAttack(s);
    try { localStorage.removeItem(s.tokenKey); } catch {}
  }

  // An in-panel question, so it faces the player even in a turned panel.
  function ask(s, text, ok) {
    return new Promise((res) => { s.ask = { text, ok, res }; render(s); });
  }

  // ---------------------------------------------------------------- render
  function renderAll() {
    seats.forEach(render);
    renderBar();
    VL.tickTimers(state, clockOffset);
  }

  function modeOf(s) {
    if (!state || !s.helloDone || !s.socket.connected) return ['connecting', null];
    if (s.notice) return ['notice', null];
    if (state.restore) return ['restore', null];
    const p = me(s);
    if (!p) return [state.phase === 'lobby' && state.players.length < state.maxPlayers ? 'join' : 'closed', null];
    return [state.phase === 'lobby' ? 'wait' : 'game', p];
  }

  const removeBtn = `<button type="button" class="link-btn" data-act="remove">${t('seat.remove')}</button>`;

  // The panel's frame is rebuilt only when its mode changes; buttons stay put between updates.
  const skeleton = {
    connecting: () => `<div class="seat-center"><div class="spinner"></div><p>${t('play.connecting')}</p></div>`,
    restore: () => `<div class="seat-center"><div class="spinner"></div><h2>${t('rs.title')}</h2><p class="muted">${t('rs.text')}</p></div>`,
    notice: () => `<div class="seat-center"><h2 data-f="title"></h2><p class="muted" data-f="text"></p>
      <button type="button" class="btn primary" data-act="notice-ok">OK</button>${removeBtn}</div>`,
    join: (s) => `<div class="seat-center"><h2>${t('table.player', { n: s.no })}</h2>
      <button type="button" class="btn primary big-btn" data-act="join">${t('join.submit')}</button>${removeBtn}</div>`,
    closed: () => `<div class="seat-center"><h2 data-f="title"></h2><p class="muted">${t('closed.text')}</p>${removeBtn}</div>`,
    wait: () => `<div class="seat-center">
        <div class="seat-av" data-f="av"></div>
        <div class="seat-name" data-f="name"></div>
        <p class="muted">${t('wait.wait')}</p>
        <div class="seat-row">
          <button type="button" class="btn" data-act="edit">${t('wait.edit')}</button>
          <button type="button" class="btn danger" data-act="leave">${t('wait.leave')}</button>
        </div>
        <label class="awake-opt"><input type="checkbox" data-act="partner"> <span>${t('partner')}</span></label>
      </div>`,
    game: () => `<div class="s-head"><span class="g-av" data-f="av"></span><span class="s-name" data-f="name"></span><span class="s-star" data-f="star"></span></div>
      <div class="s-turn" data-f="turn"></div>
      <div class="s-life">
        <button type="button" class="lbtn minus" data-act="life" data-d="-5">−5</button>
        <button type="button" class="lbtn minus" data-act="life" data-d="-1">−1</button>
        <div class="g-life" data-f="life"></div>
        <button type="button" class="lbtn plus" data-act="life" data-d="1">+1</button>
        <button type="button" class="lbtn plus" data-act="life" data-d="5">+5</button>
      </div>
      <div class="s-undo"><button type="button" class="undo-btn off" data-act="undo" data-f="undo">${t('undo')}</button><span class="undo-err" data-f="undoErr"></span>
        <button type="button" class="atk-btn s-atk hidden" data-act="atk-open" data-f="atk">${esc(t('atk.open'))}</button></div>
      <div class="atk-out s-atk-out" data-f="atkOut" aria-live="polite"></div>
      <div class="s-dice dice-result" data-f="dice" aria-live="polite"></div><div class="undo-err" data-f="rollErr"></div>
      <div class="s-status" data-f="status"></div>
      <button type="button" class="s-cmd" data-act="cmd" data-f="cmd"></button>`,
  };

  function render(s) {
    const [mode, p] = modeOf(s);
    s.el.dataset.mode = mode;
    if (p) {
      const hex = VL.colorHex(state, p.color);
      s.el.style.setProperty('--c', hex);
      s.el.style.setProperty('--t', VL.textOn(hex));
    } else {
      s.el.style.removeProperty('--c');
      s.el.style.removeProperty('--t');
    }
    if (mode !== s.mode) {
      s.mode = mode;
      s.lastLife = null;
      if (mode !== 'game') { s.cmdOpen = false; resetAttack(s); }
      s.body.innerHTML = skeleton[mode](s);
    }
    const f = (name) => s.body.querySelector(`[data-f="${name}"]`);
    if (mode === 'notice') {
      f('title').textContent = t(s.notice.title);
      f('text').textContent = t(s.notice.text, s.notice.params);
    } else if (mode === 'closed') {
      const full = state.phase === 'lobby';
      f('title').textContent = t(full ? 'closed.full' : 'closed.running');
    } else if (mode === 'wait') {
      f('av').innerHTML = VLAvatars.svg(p.avatar);
      f('name').textContent = p.name;
      s.body.querySelector('[data-act="partner"]').checked = !!p.partner;
    } else if (mode === 'game') {
      renderGame(s, p, f);
    }
    renderOverlay(s, p, mode);
  }

  function renderGame(s, p, f) {
    f('av').innerHTML = VL.avatarSvg(state, p);
    f('name').textContent = p.name;
    f('star').textContent = p.id === state.startPlayerId ? '★' : '';
    const lifeEl = f('life');
    lifeEl.textContent = p.life;
    if (s.lastLife !== null && s.lastLife !== p.life) {
      lifeEl.classList.remove('down', 'up');
      void lifeEl.offsetWidth;
      lifeEl.classList.add(p.life < s.lastLife ? 'down' : 'up');
    }
    s.lastLife = p.life;

    const win = VL.winner(state);
    const st = f('status');
    if (win) {
      const iWon = win.players.some((o) => o.id === p.id);
      st.className = `s-status g-win${iWon ? ' me' : ''}`;
      st.textContent = iWon ? t(win.team ? 'game.winTeam' : 'game.winYou') : t('game.winOther', { name: VL.sideName(win) });
    } else if (VL.isDead(p, state)) {
      st.className = 's-status g-dead';
      st.textContent = VL.outLabel(p);
    } else {
      st.className = 's-status hidden';
      st.textContent = '';
    }
    // The way back is right here, not only in the sheet, also when conceding ended the game.
    if (p.conceded) st.insertAdjacentHTML('beforeend', ` <button type="button" class="atk-btn s-back" data-act="concede">${esc(t('concede.off'))}</button>`);

    const maxCmd = Math.max(0, ...VL.cmdValues(p));
    const cmd = f('cmd');
    cmd.innerHTML = `${t('table.cmd')}${maxCmd ? ` <span class="cmd-max${maxCmd >= 21 ? ' lethal' : ''}">· ${t('game.cmdMax', { n: maxCmd })}</span>` : ''}`;
    cmd.classList.toggle('open', s.cmdOpen);

    renderTurn(s, p, win, f('turn'));
    syncAttack(s, p, f);
    if (VL.concedeState(p, state) !== 'on') s.drnForm = null;
    if (s.drnForm) s.drnForm = VL.drainForm(s.drnForm);
    syncUndo(s, p);
  }

  // ---------------------------------------------------------------- direct attack
  // As on the phone, with the forms kept per seat: the sheet and the dialog are overlays of the seat
  // (renderOverlay), so the other seats stay usable.
  function resetAttack(s) {
    s.atkForm = null;
    s.drnForm = null;
    s.blkForm = { id: null };
    s.blkAttack = null;
    s.blkBusy = false;
    s.blkFresh = false;
  }
  function syncAttack(s, p, f) {
    const on = !!state.settings.directAttack && state.phase === 'running';
    // Eliminated players and a finished game take no part (the server refuses and drops their attacks).
    const canAttack = on && !VL.winner(state) && !VL.isDead(p, state);
    f('atk').classList.toggle('hidden', !canAttack);
    const out = f('atkOut');
    const outHtml = on ? VL.attackOutHtml(state, p, 'data-act="atk"') : '';
    if (out.dataset.html !== outHtml) { out.dataset.html = outHtml; VL.replaceKeepFocus(out, outHtml); }
    const asked = on ? VL.attacksBy(state, p.id).filter((a) => a.cancel).length : 0;
    if (asked > (s.cancelAsked || 0)) buzz([80, 60, 80]);
    s.cancelAsked = asked;
    if (!canAttack) s.atkForm = null;
    if (s.atkForm) s.atkForm = VL.attackForm(state, p, s.atkForm);
    // The dialog: open attacks on this player, oldest first.
    const at = on ? VL.attacksOn(state, p.id)[0] : null;
    s.blkAttack = at || null;
    if (!at) { s.blkForm = { id: null }; s.blkBusy = false; return; }
    if (s.blkForm.id !== at.id) { s.blkForm = { id: at.id }; s.blkBusy = false; s.blkFresh = true; buzz([80, 60, 80]); }
    s.blkForm = { ...VL.blockForm(at, s.blkForm), id: at.id };
    s.blkUndo = !!VL.undoEntry(state, p.id, Date.now() + clockOffset, s.undone || 0);
  }
  const blockDialog = (s) => `<div class="seat-card blk-card" role="alertdialog" aria-label="${esc(t('atk.open'))}">${VL.blockDialogHtml(state, s.blkAttack, s.blkForm, 'data-act="blk"', { undo: !!s.blkUndo })}</div>`;
  const attackSheet = (s, p) => `<div class="seat-sheet atk-sheet" role="dialog" aria-label="${esc(t('atk.open'))}">${VL.attackSheetHtml(state, p, s.atkForm, 'data-act="atk"')}</div>`;
  function closeSheet(s) { s.atkForm = null; render(s); }
  function attackAction(s, b) {
    const d = b.dataset;
    if (d.atkAct === 'withdraw' || d.atkAct === 'keep') {
      buzz();
      b.disabled = true;
      s.socket.emit(d.atkAct === 'keep' ? 'player:attackKeep' : 'player:attackWithdraw', { id: d.id }, (r) => {
        if (r && r.ok) return;
        if (VL.attackGone(state, r, d.id)) return;
        b.disabled = false;
        const err = s.body.querySelector('[data-f="undoErr"]');
        if (err) { err.textContent = I18N.err(r || {}); setTimeout(() => { err.textContent = ''; }, 3000); }
      });
      return;
    }
    const form = s.atkForm;
    if (!form) return;
    buzz();
    if (d.atkTo) form.to = d.atkTo;
    else if (d.atk) form[d.atk] += Number(d.d);
    else if (d.atkSlot) form.slot = Number(d.atkSlot);
    else if (d.atkAct === 'cancel') return closeSheet(s);
    else if (d.atkAct === 'send') {
      b.disabled = true;
      s.socket.emit('player:attack', { to: form.to, dmg: form.dmg, cmd: form.cmd, slot: form.slot }, (r) => {
        if (r && r.ok) return closeSheet(s);
        if (s.atkForm) s.atkForm.err = I18N.err(r || { error: 'err.notPossible' });
        s.ovHtml = null; // rebuild: the send button was disabled by hand
        render(s);
      });
      return;
    }
    form.err = '';
    render(s);
  }
  const drainSheet = (s, p) => `<div class="seat-sheet atk-sheet" role="dialog" aria-label="${esc(t('drn.title'))}">${VL.drainSheetHtml(state, p, s.drnForm, 'data-act="drn"')}</div>`;
  function drainAction(s, b) {
    const form = s.drnForm;
    if (!form) return;
    buzz();
    if (VL.drainTap(form, b.dataset)) return render(s);
    if (b.dataset.drnAct === 'cancel') { s.drnForm = null; return render(s); }
    b.disabled = true;
    s.socket.emit('player:drain', { n: form.n, gain: form.gain }, (r) => {
      if (r && r.ok) s.drnForm = null;
      else if (s.drnForm) s.drnForm.err = I18N.err(r || { error: 'err.notPossible' });
      s.ovHtml = null; // rebuild: the button was disabled by hand
      render(s);
    });
  }
  async function concedeAction(s) {
    const p = me(s);
    if (!p) return;
    const on = !p.conceded;
    if (on && !(await ask(s, t('concede.q'), t('concede.ok')))) return;
    s.cmdOpen = false;
    render(s);
    s.socket.emit('player:concede', { on }, () => {});
  }
  function undoAction(s) {
    const p = me(s);
    const e = p && VL.undoEntry(state, p.id, Date.now() + clockOffset, s.undone || 0);
    buzz();
    s.socket.emit('player:undo', {}, (r) => {
      const err = s.body.querySelector('[data-f="undoErr"]');
      if (r && r.ok) { if (e) s.undone = e.at; } else if (err) {
        err.textContent = I18N.err(r || {});
        setTimeout(() => { err.textContent = ''; }, 3000);
      }
      const cur = me(s);
      if (cur) syncUndo(s, cur);
    });
  }
  function blockAction(s, b) {
    const d = b.dataset;
    const form = s.blkForm;
    if (!form.id) return;
    buzz();
    if (d.blk) { form[d.blk] += Number(d.d); form.err = ''; return render(s); }
    if (d.blkAct === 'undo') return undoAction(s);
    if (d.blkAct === 'all') { form.block = form.blockCmd = VL.ATTACK_MAX; form.err = ''; return render(s); } // capped by VL.blockForm
    if (d.blkAct === 'cancel') {
      b.disabled = true;
      s.socket.emit('player:attackCancel', { id: form.id }, (r) => {
        if ((r && r.ok) || VL.attackGone(state, r, d.id)) return;
        if (s.blkForm.id === d.id) s.blkForm.err = I18N.err(r || { error: 'err.notPossible' });
        s.ovHtml = null;
        render(s);
      });
      return;
    }
    if (d.blkAct !== 'confirm') return;
    s.blkBusy = true;
    b.disabled = true;
    const id = form.id;
    s.socket.emit('player:block', { id, block: form.block, blockCmd: form.blockCmd }, (r) => {
      if (r && r.ok) return; // stays disabled until the state without this attack arrives
      s.blkBusy = false;
      if (s.blkForm.id === id) s.blkForm.err = I18N.err(r || { error: 'err.notPossible' });
      render(s);
    });
  }

  // "↶ Undo" in the seat for 8 s after the player's own change (s.undone = time of the entry undone last).
  function syncUndo(s, p) {
    const btn = s.body.querySelector('[data-f="undo"]');
    if (!btn) return;
    const e = p && state.phase === 'running' ? VL.undoEntry(state, p.id, Date.now() + clockOffset, s.undone || 0) : null;
    btn.classList.toggle('off', !e);
    // The block dialog covers the button: it carries its own Undo while one is possible.
    if (s.blkAttack && !!e !== !!s.blkUndo) render(s);
    const d = s.body.querySelector('[data-f="dice"]');
    if (d) {
      const roll = state.roll;
      const html = VL.rollLineHtml(state, roll, Date.now() + clockOffset);
      if (d.dataset.html !== html) { d.dataset.html = html; d.innerHTML = html; }
    }
  }

  function renderTurn(s, p, win, el) {
    const tn = state.turn;
    const on = !win && tn && tn.status !== 'off';
    el.classList.toggle('hidden', !on);
    el.classList.remove('mine');
    if (!on) { s.wasMyTurn = false; el.innerHTML = ''; return; }
    const name = (id) => { const o = state.players.find((x) => x.id === id); return o ? esc(o.name) : '?'; };
    if (tn.status === 'seating') {
      el.innerHTML = `<span class="t-msg">${t('pturn.seating')}</span>`;
    } else if (tn.status === 'confirm') {
      const k = tn.order.indexOf(p.id);
      el.innerHTML = `<span class="t-msg">${k === tn.confirmed ? t('pturn.pleaseConfirm') : t('pturn.waitFor', { name: name(tn.order[tn.confirmed]), i: tn.confirmed + 1, n: tn.order.length })}</span>`;
    } else if (tn.status === 'running') {
      const mine = tn.order[tn.active] === p.id;
      el.classList.toggle('mine', mine);
      // The end-turn button is kept between updates, so a tap is never lost.
      const combat = VL.inCombat(state);
      const timer = state.settings.turnTimer > 0;
      const key = `${mine ? `mine:${tn.number}` : `other:${tn.order[tn.active]}`}:${combat}:${timer}`;
      if (el.dataset.key !== key) {
        el.dataset.key = key;
        // With the turn timer: the active player pauses it for the combat phase.
        const combatBtn = timer
          ? `<button type="button" class="btn s-combat${combat ? ' on' : ''}" data-act="combat" data-on="${!combat}">${t(combat ? 'pturn.combatEnd' : 'pturn.combat')}</button>` : '';
        el.innerHTML = mine
          ? `<span class="t-label">${t('pturn.mine', { n: tn.number })}</span><span class="t-timer" data-turn-timer></span>
             <span class="s-btns">${combatBtn}<button type="button" class="btn primary s-end" data-act="end">${t('pturn.end')}</button></span>`
          : `<span class="t-label">${t('pturn.other', { name: name(tn.order[tn.active]) })}</span><span class="t-timer" data-turn-timer></span>
             ${combat ? `<span class="t-combat">${t('turn.combat')}</span>` : ''}`;
      }
      if (mine && !s.wasMyTurn) buzz([120, 80, 120]);
      s.wasMyTurn = mine;
      return;
    }
    el.dataset.key = '';
  }

  // Overlays inside the panel: a question, the seating confirmation, the commander damage.
  function renderOverlay(s, p, mode) {
    let html = '';
    const tn = state && state.turn;
    if (s.ask) {
      html = `<div class="seat-card"><p>${esc(s.ask.text)}</p>
        <div class="seat-row"><button type="button" class="btn ghost" data-act="ask-no">${t('dlg.cancel')}</button>
        <button type="button" class="btn danger" data-act="ask-yes">${esc(s.ask.ok)}</button></div></div>`;
    } else if (mode === 'game' && s.blkAttack) {
      html = blockDialog(s);
    } else if (mode === 'game' && tn && tn.status === 'confirm' && tn.order.indexOf(p.id) === tn.confirmed && !VL.winner(state)) {
      const k = tn.confirmed;
      const name = (id) => { const o = state.players.find((x) => x.id === id); return o ? esc(o.name) : '?'; };
      html = `<div class="seat-card"><h2>${t('confirm.title')}</h2>
        <p>${k === 0 ? t('pturn.first') : t('pturn.after', { name: name(tn.order[k - 1]) })}</p>
        <ol class="confirm-order">${tn.order.map((id) => `<li class="${id === p.id ? 'me' : ''}">${name(id)}</li>`).join('')}</ol>
        <button type="button" class="btn primary" data-act="confirm-yes">${t('confirm.yes')}</button>
        <button type="button" class="link-btn" data-act="confirm-no">${t('confirm.no')}</button></div>`;
    } else if (mode === 'game' && s.atkForm) {
      html = attackSheet(s, p);
    } else if (mode === 'game' && s.drnForm) {
      html = drainSheet(s, p);
    } else if (mode === 'game' && s.cmdOpen) {
      html = cmdSheet(p);
    }
    s.ov.classList.toggle('hidden', !html);
    if (s.ovHtml !== html) {
      s.ovHtml = html;
      // Keep what is being typed into the counter name field across an update from elsewhere.
      const input = s.ov.querySelector('.ctr-input');
      const typed = input ? input.value : '';
      const focused = input && document.activeElement === input;
      const err = s.ov.querySelector('.ctr-err');
      const errText = err ? err.textContent : '';
      VL.replaceKeepFocus(s.ov, html);
      const next = s.ov.querySelector('.ctr-input');
      if (next && typed) next.value = typed;
      if (next && focused) next.focus();
      const nextErr = s.ov.querySelector('.ctr-err');
      if (nextErr) nextErr.textContent = errText;
    }
    const confirm = s.ov.querySelector('.blk-confirm');
    if (confirm) {
      confirm.disabled = s.blkBusy;
      // A new attack puts the focus on Confirm, unless someone is busy in another seat.
      const a = document.activeElement;
      if (s.blkFresh && (!a || a === document.body || s.el.contains(a))) confirm.focus();
    }
    s.blkFresh = false;
  }

  function cmdSheet(p) {
    const rows = VL.cmdRowsHtml(state, p, 'data-act="cbtn"');
    const concede = VL.concedeLabel(p, state);
    const acts = `${VL.concedeState(p, state) === 'on' ? `<button type="button" class="atk-btn" data-act="drn-open">${esc(t('drn.open'))}</button>` : ''}
      ${concede ? `<button type="button" class="atk-btn" data-act="concede">${esc(concede)}</button>` : ''}`;
    return `<div class="seat-sheet">
      <div class="sheet-head"><h2>${t('game.cmdTitle')}</h2><button type="button" class="sheet-close" data-act="cmd" aria-label="${esc(t('dlg.cancel'))}">✕</button></div>
      <div class="cmd-list">${rows || `<p class="cmd-hint">${t('game.noOpp')}</p>`}</div>
      <label class="awake-opt"><input type="checkbox" data-act="partner"${p.partner ? ' checked' : ''}> <span>${t('partner')}</span></label>
      <div class="mk-wrap">${VL.markersHtml(state, p, 'data-act="mk"')}</div>
      <div class="act-row">${acts}</div>
      <h2 class="sheet-sub">${t('dice.title')}</h2>
      ${VL.diceHtml('data-act="roll"')}
      <h2 class="sheet-sub">${t('ctr.title')}</h2>
      <div class="cmd-list">${VL.countersHtml(state, p, 'data-act="ctr"')}</div>
      ${VL.counterFormHtml(p)}
      <button type="button" class="dice-btn dice-cancel" data-act="cmd">${esc(t('dlg.cancel'))}</button>
    </div>`;
  }

  // ---------------------------------------------------------------- bar in the middle
  // Add a player, install as app, full screen (lobby only).
  const bar = document.createElement('div');
  bar.className = 'table-bar';
  bar.innerHTML = `<button type="button" class="bar-btn" data-bar="add" aria-label="${esc(t('seat.add'))}">＋</button>
    <button type="button" class="bar-btn pwa-install" aria-label="${esc(t('pwa.install'))}">📲</button>
    <button type="button" class="bar-btn pwa-fs" aria-label="${esc(t('pwa.fullscreen'))}">⛶</button>`;
  document.body.appendChild(bar);
  bar.querySelector('[data-bar="add"]').onclick = () => {
    const id = VLShared.add();
    if (id) location.href = `/play?seat=${enc(id)}`;
  };
  function renderBar() {
    bar.querySelector('[data-bar="add"]').classList.toggle('hidden', !state || !VLShared.canAdd());
    VLPwa.sync();
    // Only in the lobby: during the game the middle of the screen belongs to the panels.
    const lobby = !!state && state.phase === 'lobby';
    bar.classList.toggle('hidden', !lobby || ![...bar.children].some((b) => !b.classList.contains('hidden')));
  }

  // ---------------------------------------------------------------- actions
  // Adding an own counter (button or Enter in the name field); errors show in the sheet.
  root.addEventListener('submit', (e) => {
    const form = e.target.closest('.ctr-form');
    if (!form) return;
    e.preventDefault();
    const s = seatOf(form.closest('.seat'));
    if (!s) return;
    const input = form.querySelector('.ctr-input');
    s.socket.emit('player:counterAdd', { name: input.value }, (r) => {
      const err = s.ov.querySelector('.ctr-err');
      if (err) err.textContent = r && r.error ? t(r.error) : '';
      if (r && r.ok) { const cur = s.ov.querySelector('.ctr-input'); if (cur) cur.value = ''; }
    });
  });

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled || b.matches('input')) return;
    const s = seatOf(b.closest('.seat'));
    if (!s) return;
    const so = s.socket;
    switch (b.dataset.act) {
      case 'flip': setRot(s.el, s.no - 1, VLShared.flip(s.id)); break;
      case 'join': location.href = `/play?seat=${enc(s.id)}`; break;
      case 'edit': location.href = `/play?seat=${enc(s.id)}&edit=1`; break;
      case 'remove': VLShared.remove(s.id); location.replace('/play'); break;
      case 'leave':
        if (!(await ask(s, t('seat.removeQ'), t('seat.removeOk')))) return;
        so.emit('player:leave', {}, () => { forget(s); VLShared.remove(s.id); location.replace('/play'); });
        break;
      case 'notice-ok': s.notice = null; render(s); break;
      case 'life': buzz(); so.emit('player:life', { delta: Number(b.dataset.d) }); break;
      case 'undo': undoAction(s); break;
      case 'roll':
        buzz();
        s.cmdOpen = false;
        render(s);
        so.emit('player:roll', { kind: b.dataset.roll }, (r) => {
          const err = s.body.querySelector('[data-f="rollErr"]');
          if (!(r && r.ok) && err) { err.textContent = I18N.err(r || {}); setTimeout(() => { err.textContent = ''; }, 3000); }
        });
        break;
      case 'cmd': s.cmdOpen = !s.cmdOpen; render(s); break;
      case 'atk-open': buzz(); s.cmdOpen = false; s.atkForm = {}; render(s); break;
      case 'atk': attackAction(s, b); break;
      case 'drn-open': buzz(); s.cmdOpen = false; s.drnForm = {}; render(s); break;
      case 'drn': drainAction(s, b); break;
      case 'concede': concedeAction(s); break;
      case 'blk': blockAction(s, b); break;
      case 'ctr':
        if (b.classList.contains('ctr-del')) {
          const c = ((me(s) || {}).counters || []).find((x) => x.id === b.dataset.id);
          if (c && (await ask(s, t('ctr.removeQ', { name: c.name }), t('ctr.remove')))) so.emit('player:counterRemove', { id: c.id }, () => {});
        } else { buzz(); so.emit(...VL.counterEvent(b), () => {}); }
        break;
      case 'mk': buzz(); so.emit('player:marker', { kind: b.dataset.mk, on: !b.classList.contains('on') }, () => {}); break;
      case 'cbtn':
        buzz();
        so.emit('player:cmd', { fromId: b.dataset.from, slot: Number(b.dataset.slot || 1), delta: Number(b.dataset.d) });
        break;
      case 'end': b.disabled = true; buzz(25); so.emit('player:endTurn', {}, () => {}); break;
      case 'combat': b.disabled = true; buzz(20); so.emit('player:combat', { on: b.dataset.on === 'true' }, () => {}); break;
      case 'confirm-yes': buzz(20); so.emit('player:confirmOrder', { ok: true }, () => {}); break;
      case 'confirm-no':
        if (await ask(s, t('confirm.noQ'), t('confirm.noOk'))) so.emit('player:confirmOrder', { ok: false }, () => {});
        break;
      case 'ask-yes': case 'ask-no': {
        const a = s.ask;
        s.ask = null;
        render(s);
        if (a) a.res(b.dataset.act === 'ask-yes');
        break;
      }
    }
  });
  root.addEventListener('change', (e) => {
    const el = e.target.closest('input[data-act="partner"]');
    const s = el && seatOf(el.closest('.seat'));
    if (s) { buzz(); s.socket.emit('player:partner', { on: el.checked }, () => {}); }
  });

  // Escape closes the attack sheet of the seat that has the focus; the other seats are left alone.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const s = document.activeElement && seatOf(document.activeElement.closest('.seat'));
    if (!s || s.blkAttack || s.ask) return;
    if (s.atkForm || s.drnForm) { s.drnForm = null; closeSheet(s); }
  });

  setInterval(() => state && VL.tickTimers(state, clockOffset), 250);
  setInterval(() => { if (state) for (const s of seats) { const p = me(s); if (p && s.mode === 'game') syncUndo(s, p); } }, 100); // also the pace of the spinning dice faces
  renderAll();
})();
