// Game master console (/admin, and the admin dialog on /): PIN login, players, settings, the table
// editor, turns and the code that moves a player to a new device. Actions are 'admin:*' messages,
// answered only after the PIN login. display.js calls init() once with the page (its socket, mode
// and the current state) and render() after every state update.
window.VLConsole = {
  init(page) {
    const { $, t, MODE, socket, avatar } = page;
    let isAdmin = false;
    const openCmd = new Set(); // admin rows with commander damage expanded
    const openEdit = new Set(); // phones: admin rows with colour, avatar and team shown
    let headPhase = null; // the phase the address block was opened or closed for

    // "View log": the end of the action log, newest lines at the bottom.
    function loadLog() {
      socket.emit('admin:log', {}, (r) => {
        if (!r || !r.ok) { $('logText').textContent = I18N.err(r || {}); return; }
        $('logFile').textContent = r.file + (r.cut ? ` · ${t('log.cut')}` : '');
        $('logText').textContent = r.text || t('log.empty');
        $('logText').scrollTop = $('logText').scrollHeight;
      });
    }

    // ---------------------------------------------------------------- console status (/admin)
    function renderConsoleInfo() {
      if (MODE !== 'admin') return;
      const dash = $('dashStatus');
      dash.textContent = page.state.displays ? t('ci.dashOk') + (page.state.displays > 1 ? ` (${page.state.displays}×)` : '') : t('ci.dashWarn');
      dash.className = 'dash-status ' + (page.state.displays ? 'ok' : 'warn');
      const online = page.state.players.filter((p) => p.connected).length;
      const starter = page.state.players.find((p) => p.id === page.state.startPlayerId);
      const win = VL.winner(page.state);
      $('gameStatus').textContent = page.state.restore
        ? t('status.restore')
        : page.state.phase === 'running'
        ? t('status.running', { n: page.state.players.length, name: starter ? starter.name : '–' }) + (win ? t('status.won', { name: VL.sideName(win) }) : '')
        : t('status.lobby', { n: page.state.players.length, max: page.state.maxPlayers, online });
      // Nobody can join during a game: the addresses fold into one line when it starts and open again in
      // the lobby. In between the game master opens and closes them as they like.
      $('headStatus').textContent = `${$('gameStatus').textContent} · ${dash.textContent}`;
      const phase = page.state.restore ? 'lobby' : page.state.phase;
      if (phase !== headPhase) { headPhase = phase; $('consoleHead').open = phase !== 'running'; }
    }


    // ---------------------------------------------------------------- admin login on (re)connect
    socket.on('connect', () => {
      const pin = MODE !== 'dash' && sessionStorage.getItem('vl-pin');
      if (pin) socket.emit('admin:auth', { pin }, (r) => { isAdmin = r.ok; renderAdmin(); });
    });

    const claimModal = $('claimModal');

    // ---------------------------------------------------------------- admin
    const modal = $('adminModal');
    if (MODE === 'admin') modal.classList.remove('hidden');
    const closeModal = () => { if (MODE !== 'admin') modal.classList.add('hidden'); };
    $('adminBtn').onclick = () => {
      modal.classList.remove('hidden');
      renderAdmin();
      if (!isAdmin) setTimeout(() => $('pinInput').focus(), 50);
    };
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close]')) closeModal();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && claimModal.classList.contains('hidden')) closeModal(); });

    // First start: set the admin PIN (only accepted from the server machine itself).
    const IS_LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname);
    $('setupForm').onsubmit = (e) => {
      e.preventDefault();
      const pin = $('setupPin').value;
      if (pin.length < 4) { $('setupError').textContent = t('setup.tooShort'); return; }
      if (pin !== $('setupPin2').value) { $('setupError').textContent = t('setup.mismatch'); return; }
      socket.emit('admin:setupPin', { pin }, (r) => {
        if (!r || !r.ok) { $('setupError').textContent = I18N.err(r) || t('setup.failed'); return; }
        sessionStorage.setItem('vl-pin', pin);
        $('setupError').textContent = '';
        $('setupPin').value = $('setupPin2').value = '';
        isAdmin = true;
        renderAdmin();
      });
    };

    // Change the PIN (System settings). The server logs out other consoles.
    $('pinChangeForm').onsubmit = (e) => {
      e.preventDefault();
      const msg = $('pinChangeMsg');
      const current = $('pinCurrent').value, pin = $('pinNew').value;
      msg.classList.add('error');
      if (pin.length < 4) { msg.textContent = t('setup.tooShort'); return; }
      if (pin !== $('pinNew2').value) { msg.textContent = t('setup.mismatch'); return; }
      socket.emit('admin:changePin', { current, pin }, (r) => {
        if (!r || !r.ok) { msg.textContent = I18N.err(r) || t('setup.failed'); return; }
        sessionStorage.setItem('vl-pin', pin);
        $('pinCurrent').value = $('pinNew').value = $('pinNew2').value = '';
        msg.classList.remove('error');
        msg.textContent = t('pinChange.done');
      });
    };
    socket.on('admin:revoked', () => {
      isAdmin = false;
      sessionStorage.removeItem('vl-pin');
      $('pinError').textContent = t('pinChange.revoked');
      renderAdmin();
    });

    $('pinForm').onsubmit = (e) => {
      e.preventDefault();
      const pin = $('pinInput').value;
      socket.emit('admin:auth', { pin }, (r) => {
        isAdmin = r.ok;
        if (r.ok) { sessionStorage.setItem('vl-pin', pin); $('pinError').textContent = ''; $('pinInput').value = ''; }
        else $('pinError').textContent = r.error ? I18N.err(r) : t('pin.wrong');
        renderAdmin();
      });
    };

    // confirm: optional question; shown in an in-page dialog (window.confirm is unreliable in web views)
    async function send(event, data, confirm) {
      if (confirm) {
        const c = typeof confirm === 'string' ? { text: confirm } : confirm;
        if (!(await vlConfirm(c.text, { ok: c.ok || t('dlg.yes'), danger: c.danger }))) return;
      }
      socket.emit(event, data, (r) => {
        $('adminError').textContent = I18N.err(r);
        if (r && r.error === 'err.noAdmin') { isAdmin = false; sessionStorage.removeItem('vl-pin'); renderAdmin(); }
      });
    }

    // Open direct attacks: the game master can answer for an absent phone or take an attack back.
    let attacksHtml = '';
    function renderAttacks() {
      const open = page.state.restore || page.state.phase !== 'running' ? [] : page.state.attacks || [];
      $('admAttacks').classList.toggle('hidden', !open.length);
      const title = open.length ? t('adm.attacks', { n: open.length }) : '';
      if ($('admAttacksTitle').textContent !== title) $('admAttacksTitle').textContent = title;
      const who = (id) => {
        const p = page.state.players.find((x) => x.id === id);
        return p ? `<span class="adm-atk-p" style="--c:${VL.colorHex(page.state, p.color)}">${avatar(p, 'ap-av')}<b>${VL.esc(p.name)}</b></span>` : '';
      };
      const html = open.map((a) => {
        const d = page.state.players.find((x) => x.id === a.to);
        const btn = (act, label) => `<button type="button" class="btn" data-atk-gm="${act}" data-id="${VL.esc(a.id)}">${VL.esc(label)}</button>`;
        return `<div class="adm-atk-row">
          <div class="adm-atk-who">${who(a.from)}<span class="adm-atk-to" role="img" aria-label="${VL.esc(t('atk.attacks'))}">⚔ →</span>${who(a.to)}</div>
          <p class="adm-atk-dmg"><b>${a.dmg}</b> ${VL.esc(t('atk.dmg'))}${a.cmd ? `, ${VL.esc(t(a.slot === 2 ? 'atk.ofCmd2' : 'atk.ofCmd', { n: a.cmd }))}` : ''}</p>
          <p class="adm-atk-res">${VL.attackResult(page.state, a).map(VL.esc).join('<br>')}</p>
          ${a.cancel ? `<p class="adm-atk-ask">${VL.esc(t('atk.asksCancel', { name: d ? d.name : '?' }))}</p>` : ''}
          <div class="adm-atk-btns">${btn('confirm', t('atk.apply'))}${btn('withdraw', t('atk.withdraw'))}</div>
        </div>`;
      }).join('');
      // Unchanged rows stay as they are: buttons switched off by a click stay off until the answer.
      if (html === attacksHtml) return;
      attacksHtml = html;
      VL.replaceKeepFocus($('admAttackList'), html);
    }
    $('admAttackList').onclick = (e) => {
      const b = e.target.closest('[data-atk-gm]');
      if (!b || b.disabled) return;
      // One answer per attack: a double click must not send twice.
      const btns = b.closest('.adm-atk-row').querySelectorAll('[data-atk-gm]');
      btns.forEach((x) => { x.disabled = true; });
      socket.emit(b.dataset.atkGm === 'confirm' ? 'admin:attackConfirm' : 'admin:attackWithdraw', { id: b.dataset.id }, (r) => {
        if (r && r.ok) return;
        // Already answered or withdrawn elsewhere: nothing to report.
        if (!VL.attackGone(page.state, r, b.dataset.id)) { $('adminError').textContent = I18N.err(r); btns.forEach((x) => { x.disabled = false; }); }
        if (r && r.error === 'err.noAdmin') { isAdmin = false; sessionStorage.removeItem('vl-pin'); renderAdmin(); }
      });
    };

    function renderAdmin() {
      $('pinView').classList.toggle('hidden', isAdmin);
      $('adminView').classList.toggle('hidden', !isAdmin);
      const setup = !!(page.state && page.state.pinSetup) && !isAdmin;
      $('pinLogin').classList.toggle('hidden', setup);
      $('pinSetup').classList.toggle('hidden', !setup || !IS_LOCAL);
      $('pinSetupRemote').classList.toggle('hidden', !setup || IS_LOCAL);
      if (!isAdmin || !page.state || modal.classList.contains('hidden')) return;
      renderAttacks(); // also while someone types: a player is waiting for the answer
      // Don't rebuild while someone types into a field.
      const active = document.activeElement;
      if (active && active.closest && active.closest('#adminView') && active.matches('input[type=text], input[type=number]')) {
        renderAdmin.pending = true;
        return;
      }
      renderAdmin.pending = false;

      // After a restart nothing else can be done until the game master picks a session.
      const r = page.state.restore;
      $('adminView').classList.toggle('restore-pending', !!r);
      $('restoreBox').classList.toggle('hidden', !r);
      if (r) {
        const when = new Date(r.savedAt).toLocaleString(I18N.locale, { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
        $('restoreText').innerHTML = t(r.players.length === 1 ? 'restore.text1' : 'restore.textN', {
          when: VL.esc(when),
          what: t(r.phase === 'running' ? 'restore.running' : 'restore.lobby'),
          n: r.players.length,
          names: r.players.map(VL.esc).join(', '),
        });
        return;
      }

      const running = page.state.phase === 'running';
      const actions = running
        ? [
            ['admin:rerollStart', t(page.state.startPlayerId ? 'act.reroll' : 'act.draw'), '', null],
            ['admin:restart', t('act.restart'), '', t('act.restartQ')],
            ['admin:toLobby', t('act.lobby'), '', t('act.lobbyQ')],
          ]
        : [
            ['admin:start', t('act.start', { n: page.state.players.length }), 'primary', null],
          ];
      const actBtn = (i) => { const [ev, label, cls] = actions[i]; return `<button class="btn ${cls}" data-act="${i}" ${ev === 'admin:start' && !page.state.players.length ? 'disabled' : ''}>${label}</button>`; };
      // During a game the two buttons that reset the points stand apart from the harmless ones.
      $('adminActions').innerHTML = actBtn(0) + (running
        ? `<div class="adm-dice"><span class="hint">${t('dice.title')}</span> ${VL.diceHtml()}</div>
          <div class="adm-reset"><span class="hint">${t('adm.resetsPoints')}</span> ${actBtn(1)}${actBtn(2)}</div>` : '');
      $('adminActions').querySelectorAll('[data-act]').forEach((b) => {
        const [ev, , , conf] = actions[Number(b.dataset.act)];
        b.onclick = () => send(ev, {}, conf);
      });
      $('adminActions').querySelectorAll('[data-roll]').forEach((b) => { b.onclick = () => send('admin:roll', { kind: b.dataset.roll }); });
      $('logoutBtn').onclick = () => {
        isAdmin = false;
        sessionStorage.removeItem('vl-pin');
        socket.emit('admin:auth', { pin: '' });
        renderAdmin();
      };
      $('logRefresh').onclick = loadLog;
      $('logView').ontoggle = () => { if ($('logView').open) loadLog(); };
      $('resetAllBtn').onclick = () => send('admin:resetAll', {}, { text: t('reset.q'), ok: t('reset.btn') });

      $('setFormat').innerHTML = page.state.formats
        .map((f) => `<option value="${f.id}" ${f.id === page.state.settings.format ? 'selected' : ''}>${VL.esc(VL.formatName(f))}${f.life ? ` – ${t('fmt.life', { life: f.life })}` : ''}</option>`)
        .join('');
      $('setFormat').onchange = (e) => send('admin:settings', { format: e.target.value });
      $('setLife').value = page.state.settings.startingLife;
      $('setLife').onchange = (e) => send('admin:settings', { startingLife: e.target.value });
      $('setShared').checked = !!page.state.settings.sharedLife;
      $('setShared').onchange = (e) => send('admin:settings', { sharedLife: e.target.checked });
      // Two-Headed Giant needs teams: say who has none yet.
      const solo = page.state.settings.sharedLife ? page.state.players.filter((p) => !p.team) : [];
      $('sharedHint').classList.toggle('hidden', !solo.length);
      $('sharedHint').textContent = solo.length ? t('set.sharedHint', { names: solo.map((p) => p.name).join(', ') }) : '';
      $('setAutoStart').checked = page.state.settings.autoStart !== false;
      $('setAutoStart').onchange = (e) => send('admin:settings', { autoStart: e.target.checked });
      $('setCmdLife').checked = page.state.settings.cmdAffectsLife;
      $('setCmdLife').onchange = (e) => send('admin:settings', { cmdAffectsLife: e.target.checked });
      $('setDirectAttack').checked = !!page.state.settings.directAttack;
      $('setDirectAttack').onchange = (e) => send('admin:settings', { directAttack: e.target.checked });
      $('setAnim').checked = page.state.settings.animations !== false;
      $('setAnim').onchange = (e) => send('admin:settings', { animations: e.target.checked });
      const tt = page.state.settings.turnTimer;
      $('setTimer').value = tt === null || tt === undefined ? '' : String(tt);
      $('setTimer').onchange = (e) => send('admin:settings', { turnTimer: e.target.value === '' ? null : Number(e.target.value) });
      $('setLanguage').innerHTML = I18N.LANGS
        .map((l) => `<option value="${l.id}" ${l.id === page.state.settings.language ? 'selected' : ''}>${l.name}</option>`)
        .join('');
      $('setLanguage').onchange = (e) => send('admin:settings', { language: e.target.value });
      // Local name in the network (vibelife.local); empty = off.
      if (document.activeElement !== $('setMdns')) $('setMdns').value = page.state.localName || '';
      $('pinChangeForm').classList.toggle('hidden', !!page.state.pinFromEnv);
      $('pinEnvHint').classList.toggle('hidden', !page.state.pinFromEnv);
      $('setMdns').placeholder = page.state.localDefault || t('set.mdnsOff');
      $('setMdns').onchange = (e) => send('admin:settings', { mdnsName: e.target.value.trim() });
      const port = location.port ? ':' + location.port : '';
      $('mdnsHint').textContent = page.state.localHost ? t('set.mdnsOn', { url: `http://${page.state.localHost}${port}` })
        : !page.state.localName ? t('set.mdnsHintOff')
        : page.state.localError ? t('set.mdnsError', { error: page.state.localError }) : t('set.mdnsWait');
      // Own address for QR codes, e.g. https://game.example.net; empty = the default from the environment.
      if (document.activeElement !== $('setOwnUrl')) $('setOwnUrl').value = page.state.settings.publicUrl || '';
      $('setOwnUrl').placeholder = page.state.ownAddressDefault || 'https://game.example.net';
      $('setOwnUrl').onchange = (e) => send('admin:settings', { publicUrl: e.target.value.trim() });
      $('ownUrlHint').textContent = page.state.ownAddress ? t('set.ownUrlOn', { url: page.state.ownAddress }) : t('set.ownUrlOff');
      renderTable();

      if (!page.state.players.length) {
        $('adminPlayers').innerHTML = `<p class="hint">${t('adm.noPlayers')}</p>`;
        return;
      }
      // Poison, commander tax and own counters of a player: data-ctr = kind|player|slot or counter|step.
      const counterEdit = (p) => {
        const step = (kind, key, d, value, label) => `<div class="cmd-edit"><span class="cmd-from">${label}</span>
            <button class="mini" data-ctr="${kind}|${p.id}|${key}|${-d}">−</button><b>${value}</b><button class="mini" data-ctr="${kind}|${p.id}|${key}|${d}">+</button></div>`;
        const tax = p.tax || [0, 0];
        return step('poison', '', 1, p.poison || 0, t('ctr.poison'))
          + (p.partner ? step('tax', 1, 2, tax[0], t('ctr.taxN', { n: 1 })) + step('tax', 2, 2, tax[1], t('ctr.taxN', { n: 2 })) : step('tax', 1, 2, tax[0], t('ctr.tax')))
          + (p.counters || []).map((c) => step('ctr', c.id, 1, c.value, VL.esc(c.name))).join('');
      };
      $('adminPlayers').innerHTML = page.state.players.map((p) => {
        const hex = VL.colorHex(page.state, p.color);
        const colorOpts = page.state.palette.map((c) => {
          const taken = page.state.players.some((o) => o.color === c.id && o.id !== p.id);
          return `<option value="${c.id}" ${c.id === p.color ? 'selected' : ''} ${taken ? 'disabled' : ''}>${VL.colorName(c)}${taken ? t('taken') : ''}</option>`;
        }).join('');
        const others = page.state.players.filter((o) => o.id !== p.id);
        const cmdStep = (o, n) => `
            <button class="mini" data-cmd="${p.id}|${o.id}|-1|${n}">−</button>
            <b>${o.partner ? `<small>${n}:</small>` : ''}${VL.cmdValue(p, o.id, n)}</b>
            <button class="mini" data-cmd="${p.id}|${o.id}|1|${n}">+</button>`;
        const mk = (kind, icon) => `<button class="mini mk${(page.state.markers || {})[kind] === p.id ? ' on' : ''}" data-admk="${kind}|${p.id}">${icon} ${t('mk.' + kind)}</button>`;
        const cmdRows = `<div class="cmd-edit mk-edit">${mk('monarch', '👑')}${mk('initiative', '🏰')}</div><label class="check partner-check"><input type="checkbox" data-partner="${p.id}" ${p.partner ? 'checked' : ''}> ${t('adm.partner', { name: VL.esc(p.name) })}</label>`
          + others.map((o) => `
          <div class="cmd-edit">
            <span class="dot" style="background:${VL.colorHex(page.state, o.color)}"></span>
            <span class="cmd-from">${t('adm.cmdFrom', { name: VL.esc(o.name) })}</span>
            ${cmdStep(o, 1)}${o.partner ? `<span class="cmd-gap"></span>${cmdStep(o, 2)}` : ''}
          </div>`).join('') + counterEdit(p)
          + (VL.concedeState(p, page.state) ? `<div class="cmd-edit mk-edit"><button class="mini mk" data-concede="${p.id}">${VL.concedeLabel(p, page.state)}</button></div>` : '');
        return `<div class="ap${openEdit.has(p.id) ? ' editing' : ''}" style="--c:${hex}">
          <div class="ap-main">
            <div class="ap-fields">
            <div class="ap-who">
            ${avatar(p, 'ap-av')}
            <input type="text" maxlength="${page.state.maxName}" value="${VL.esc(p.name)}" data-name="${p.id}">
            <select data-color="${p.id}">${colorOpts}</select>
            <select data-avatar="${p.id}" title="${t('adm.avatar')}">${VLAvatars.list.slice().sort((x, y) => VL.avatarName(x).localeCompare(VL.avatarName(y))).map((a) => {
              const taken = page.state.players.some((o) => o.avatar === a.id && o.id !== p.id);
              return `<option value="${a.id}" ${a.id === p.avatar ? 'selected' : ''} ${taken ? 'disabled' : ''}>${VL.esc(VL.avatarName(a))}${taken ? t('taken') : ''}</option>`;
            }).join('')}</select>
            <select data-team="${p.id}" title="${t('adm.team')}">
              <option value="">${t('adm.noTeam')}</option>
              ${Array.from({ length: page.state.maxTeams }, (_, i) => `<option value="${i + 1}" ${p.team === i + 1 ? 'selected' : ''}>${t('team', { n: i + 1 })}</option>`).join('')}
            </select>
            </div>
            <div class="ap-play">
            <div class="ap-life">
              <button class="mini" data-life="${p.id}|-5">−5</button>
              <button class="mini" data-life="${p.id}|-1">−1</button>
              <input type="number" value="${p.life}" data-setlife="${p.id}">
              <button class="mini" data-life="${p.id}|1">+1</button>
              <button class="mini" data-life="${p.id}|5">+5</button>
            </div>
            <button class="mini wide" data-toggle="${p.id}">${t('adm.commander')} ${openCmd.has(p.id) ? '▲' : '▼'}</button>
            <button class="mini ap-edit" data-edit="${p.id}" aria-expanded="${openEdit.has(p.id)}">${t('adm.edit')} ${openEdit.has(p.id) ? '▲' : '▼'}</button>
            <button class="mini reconnect ${p.connected ? '' : 'off'}" data-claim="${p.id}" title="${t('adm.reconnectTitle')}">${t('adm.reconnect')}</button>
            </div>
            </div>
            <button class="mini danger ap-kick" data-kick="${p.id}" title="${t('adm.kickTitle')}">✕</button>
          </div>
          ${openCmd.has(p.id) ? `<div class="ap-cmd">${cmdRows}</div>` : ''}
        </div>`;
      }).join('');

      const root = $('adminPlayers');
      root.querySelectorAll('[data-name]').forEach((el) => {
        el.onchange = () => send('admin:edit', { id: el.dataset.name, name: el.value });
        el.onblur = () => setTimeout(() => renderAdmin.pending && renderAdmin(), 0);
      });
      root.querySelectorAll('[data-color]').forEach((el) => { el.onchange = () => send('admin:edit', { id: el.dataset.color, color: el.value }); });
      root.querySelectorAll('[data-avatar]').forEach((el) => { el.onchange = () => send('admin:edit', { id: el.dataset.avatar, avatar: el.value }); });
      root.querySelectorAll('[data-team]').forEach((el) => { el.onchange = () => send('admin:team', { id: el.dataset.team, team: el.value || null }); });
      root.querySelectorAll('[data-life]').forEach((el) => {
        const [id, d] = el.dataset.life.split('|');
        el.onclick = () => send('admin:life', { id, delta: Number(d) });
      });
      root.querySelectorAll('[data-setlife]').forEach((el) => {
        el.onchange = () => send('admin:life', { id: el.dataset.setlife, value: el.value });
        el.onblur = () => setTimeout(() => renderAdmin.pending && renderAdmin(), 0);
      });
      root.querySelectorAll('[data-cmd]').forEach((el) => {
        const [id, fromId, d, slot] = el.dataset.cmd.split('|');
        el.onclick = () => send('admin:cmd', { id, fromId, delta: Number(d), slot: Number(slot) });
      });
      root.querySelectorAll('[data-ctr]').forEach((el) => {
        const [kind, id, key, d] = el.dataset.ctr.split('|');
        const delta = Number(d);
        el.onclick = () => {
          if (kind === 'poison') send('admin:poison', { id, delta });
          else if (kind === 'tax') send('admin:tax', { id, slot: Number(key), delta });
          else send('admin:counter', { id, counterId: key, delta });
        };
      });
      root.querySelectorAll('[data-admk]').forEach((el) => {
        const [kind, id] = el.dataset.admk.split('|');
        el.onclick = () => send('admin:marker', { kind, id: el.classList.contains('on') ? null : id });
      });
      root.querySelectorAll('[data-concede]').forEach((el) => {
        const p = page.state.players.find((x) => x.id === el.dataset.concede);
        el.onclick = () => send('admin:concede', { id: p.id, on: !p.conceded }, p.conceded ? null : { text: t('adm.concedeQ', { name: p.name }), ok: t('concede.ok') });
      });
      root.querySelectorAll('[data-partner]').forEach((el) => {
        el.onchange = () => send('admin:partner', { id: el.dataset.partner, on: el.checked });
      });
      root.querySelectorAll('[data-toggle]').forEach((el) => {
        el.onclick = () => { const id = el.dataset.toggle; openCmd.has(id) ? openCmd.delete(id) : openCmd.add(id); renderAdmin(); };
      });
      root.querySelectorAll('[data-edit]').forEach((el) => {
        el.onclick = () => { const id = el.dataset.edit; openEdit.has(id) ? openEdit.delete(id) : openEdit.add(id); renderAdmin(); };
      });
      root.querySelectorAll('[data-claim]').forEach((el) => { el.onclick = () => showClaim(el.dataset.claim); });
      root.querySelectorAll('[data-kick]').forEach((el) => {
        const p = page.state.players.find((x) => x.id === el.dataset.kick);
        el.onclick = () => send('admin:kick', { id: el.dataset.kick }, { text: t('adm.kickQ', { name: p ? p.name : t('player') }), ok: t('adm.kickOk') });
      });
    }
    // ---------------------------------------------------------------- table editor (console)
    let tblSel = null; // player id picked for placing
    let tblDrag = null; // seat being moved with the mouse
    const pname = (id) => { const p = page.state.players.find((x) => x.id === id); return p ? p.name : '?'; };

    // Seat position inside the table box; a seat never sticks out over the edge (half a seat + its number).
    const seatX = (x) => `clamp(3.2rem, ${x * 100}%, calc(100% - 3rem))`;
    const seatY = (y) => `clamp(2.2rem, ${y * 100}%, calc(100% - 1.8rem))`;
    function renderTable() {
      if (tblDrag) return; // don't pull the seat away under the mouse
      const tbl = $('tbl');
      const tn = page.state.turn;
      if (tblSel && !page.state.players.some((p) => p.id === tblSel)) tblSel = null;
      tbl.className = 'tbl shape-' + page.state.table.shape;
      $('tblShape').value = page.state.table.shape;
      const num = {};
      VL.seatOrder(page.state.table).forEach((x, i) => { num[x.index] = i + 1; });
      const active = VL.activePlayer(page.state);
      tbl.innerHTML = `<div class="tbl-top"><span>${t('tbl.clockwise')}</span></div>` + page.state.table.seats.map((x, i) => {
        const p = x.pid && page.state.players.find((o) => o.id === x.pid);
        const hex = p ? VL.colorHex(page.state, p.color) : '';
        const cls = ['seat', p ? 'taken' : 'empty', p && p.id === tblSel ? 'sel' : '', p && active && p.id === active.id ? 'active' : ''].join(' ');
        return `<div class="${cls}" data-seat="${i}" style="left:${seatX(x.x)};top:${seatY(x.y)};${p ? `background:${hex};color:${VL.textOn(hex)}` : ''}">
          <span class="seat-no">${num[i]}</span>
          <span class="seat-name">${p ? VL.esc(p.name) : t('tbl.free')}</span>
          ${p && p.id === page.state.startPlayerId && page.state.phase === 'running' ? `<span class="seat-star" title="${t('tile.start')}">★</span>` : ''}
        </div>`;
      }).join('');

      const seated = new Set(page.state.table.seats.map((x) => x.pid));
      const free = page.state.players.filter((p) => !seated.has(p.id));
      $('tblFree').innerHTML = !page.state.players.length ? '' : free.length
        ? `<div class="tbl-free-title">${t('tbl.noSeat')}</div>` + free.map((p) => {
            const hex = VL.colorHex(page.state, p.color);
            return `<button class="free-chip ${p.id === tblSel ? 'sel' : ''}" data-free="${p.id}" style="background:${hex};color:${VL.textOn(hex)}">${VL.esc(p.name)}</button>`;
          }).join('')
        : `<div class="tbl-ok">${t('tbl.allSeated')}</div>`;

      $('tblHint').innerHTML = tblSel
        ? `${t('tbl.selected', { name: VL.esc(pname(tblSel)) })}
           ${seated.has(tblSel) ? `<button class="mini" id="tblUnseat">${t('tbl.unseat')}</button>` : ''}`
        : t('tbl.help');

      $('turnPanel').innerHTML = turnPanelHtml(tn);

      tbl.querySelectorAll('.seat').forEach((el) => { el.onpointerdown = (e) => seatDown(e, el); });
      $('tblFree').querySelectorAll('[data-free]').forEach((el) => {
        el.onclick = () => { tblSel = tblSel === el.dataset.free ? null : el.dataset.free; renderTable(); };
      });
      if ($('tblUnseat')) $('tblUnseat').onclick = () => {
        const i = page.state.table.seats.findIndex((x) => x.pid === tblSel);
        tblSel = null;
        if (i >= 0) send('admin:seat', { seat: i, pid: null });
      };
      $('turnPanel').querySelectorAll('[data-turn]').forEach((el) => {
        el.onclick = () => send('admin:turn', { action: el.dataset.turn }, el.dataset.confirm ? { text: el.dataset.confirm, danger: false } : null);
      });
      VL.tickTimers(page.state, page.clockOffset);
    }

    function orderList(tn, mode) {
      return `<ol class="order">${tn.order.map((id, i) => {
        const mark = mode === 'confirm' ? (i < tn.confirmed ? '✓' : i === tn.confirmed ? '…' : '') : (i === tn.active ? '▶' : '');
        const cls = mode === 'confirm' ? (i < tn.confirmed ? 'done' : i === tn.confirmed ? 'now' : '') : (i === tn.active ? 'now' : '');
        return `<li class="${cls}"><span>${VL.esc(pname(id))}</span><b>${mark}</b></li>`;
      }).join('')}</ol>`;
    }

    function turnPanelHtml(tn) {
      if (!VL.turnsOn(page.state)) return `<p class="hint">${t('turnp.off')}</p>`;
      if (page.state.phase !== 'running') return `<p class="hint">${t('turnp.lobby')}</p>`;
      if (VL.winner(page.state)) return `<p class="hint">${t('turnp.decided')}</p>`;
      const complete = VL.seatingComplete(page.state);
      if (tn.status === 'seating') {
        const issue = tn.issue
          ? `<p class="warn">${VL.esc(t(tn.issue.after ? 'turnp.issueAfter' : 'turnp.issue', { by: tn.issue.by, after: tn.issue.after }))}</p>`
          : '';
        return `${issue}
          <p>${t('turnp.check')}</p>
          <button class="btn primary" data-turn="fixOrder" ${complete ? '' : 'disabled'}>${t('turnp.fix')}</button>
          ${complete ? '' : `<p class="hint">${t('turnp.seatAll')}</p>`}`;
      }
      if (tn.status === 'confirm') {
        return `<p>${t('turnp.confirming', { name: VL.esc(pname(tn.order[tn.confirmed])), i: tn.confirmed + 1, n: tn.order.length })}</p>
          ${orderList(tn, 'confirm')}
          <button class="btn" data-turn="skipConfirm">${t('turnp.skip')}</button>`;
      }
      return `<p class="turn-now">${t('turn.now', { n: tn.number, name: VL.esc(pname(tn.order[tn.active])) })} <span class="tt" data-turn-timer></span></p>
        ${orderList(tn, 'run')}
        <div class="turn-btns">
          <button class="btn" data-turn="prev">${t('turnp.prev')}</button>
          <button class="btn primary" data-turn="next">${t('turnp.next')}</button>
          ${page.state.settings.turnTimer > 0 ? `<button class="btn" data-turn="restartTimer">${t('turnp.restartTimer')}</button>
            <button class="btn" data-turn="${VL.inCombat(page.state) ? 'combatEnd' : 'combat'}">${t(VL.inCombat(page.state) ? 'pturn.combatEnd' : 'pturn.combat')}</button>` : ''}
          <button class="btn ghost" data-turn="fixOrder" data-confirm="${VL.esc(t('turnp.reconfirmQ'))}" ${complete ? '' : 'disabled'}>${t('turnp.reconfirm')}</button>
        </div>`;
    }

    function seatDown(e, el) {
      if (e.button !== 0) return;
      e.preventDefault();
      const i = Number(el.dataset.seat);
      tblDrag = { i, x0: e.clientX, y0: e.clientY, moved: false };
      el.setPointerCapture(e.pointerId);
      el.onpointermove = (ev) => {
        if (!tblDrag) return;
        if (!tblDrag.moved && Math.hypot(ev.clientX - tblDrag.x0, ev.clientY - tblDrag.y0) < 5) return;
        tblDrag.moved = true;
        el.classList.add('dragging');
        const r = $('tbl').getBoundingClientRect();
        tblDrag.nx = Math.min(0.97, Math.max(0.03, (ev.clientX - r.left) / r.width));
        tblDrag.ny = Math.min(0.97, Math.max(0.03, (ev.clientY - r.top) / r.height));
        el.style.left = seatX(tblDrag.nx);
        el.style.top = seatY(tblDrag.ny);
      };
      el.onpointerup = el.onpointercancel = () => {
        const d = tblDrag;
        tblDrag = null;
        el.onpointermove = el.onpointerup = el.onpointercancel = null;
        if (!d) return;
        if (d.moved) send('admin:seatPos', { seat: d.i, x: d.nx, y: d.ny });
        else clickSeat(d.i);
      };
    }

    function clickSeat(i) {
      const seat = page.state.table.seats[i];
      if (tblSel) {
        if (seat.pid !== tblSel) send('admin:seat', { seat: i, pid: tblSel });
        tblSel = null;
        renderTable();
      } else if (seat.pid) {
        tblSel = seat.pid;
        renderTable();
      }
    }

    $('tblShape').onchange = (e) => send('admin:table', { shape: e.target.value });
    $('tblAuto').onclick = () => send('admin:table', { action: 'autofill' });
    $('tblClear').onclick = () => send('admin:table', { action: 'clear' }, { text: t('tbl.clearQ'), ok: t('tbl.clearOk') });
    $('tblRelayout').onclick = () => send('admin:table', { action: 'relayout' });

    // ---------------------------------------------------------------- reconnect (seat takeover)
    let claimFor = null;
    function showClaim(id) {
      const p = page.state.players.find((x) => x.id === id);
      if (!p) return;
      socket.emit('admin:claimCode', { id }, (r) => {
        if (r.error) { $('adminError').textContent = I18N.err(r); return; }
        claimFor = id;
        $('claimName').textContent = p.name;
        $('claimQr').innerHTML = r.svg;
        $('claimUrl').textContent = r.url;
        $('claimHint').textContent = t('claim.hint', { min: r.minutes });
        claimModal.classList.remove('hidden');
      });
    }
    function hideClaim() { claimFor = null; claimModal.classList.add('hidden'); $('claimQr').innerHTML = ''; }
    claimModal.addEventListener('click', (e) => { if (e.target === claimModal || e.target.closest('[data-close-claim]')) hideClaim(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideClaim(); });
    // Close as soon as the code has been used, or if the player is gone.
    socket.on('claimed', ({ id }) => { if (id === claimFor) hideClaim(); });
    socket.on('state', (s) => { if (claimFor && !s.players.some((p) => p.id === claimFor)) hideClaim(); });

    $('restoreYes').onclick = () => send('admin:restore', { restore: true });
    $('restoreNo').onclick = () => send('admin:restore', { restore: false }, { text: t('restore.noQ'), ok: t('restore.noOk') });

    $('setLife').addEventListener('blur', () => setTimeout(() => renderAdmin.pending && renderAdmin(), 0));

    return {
      render() { renderConsoleInfo(); renderAdmin(); },
    };
  },
};
