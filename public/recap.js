// The recap under the winner on the dashboard: life totals over time, who went out and how, the
// biggest hit and the duration. Built from state.recap (server/recap.js).
(function (root) {
  const isNode = typeof module !== 'undefined';
  const VL = isNode ? require('./common.js') : root.VL;
  const I18N = isNode ? require('./i18n.js') : root.I18N;
  const t = (k, p) => I18N.t(k, p);
  const pc = (v) => `${Math.round(v * 100) / 100}%`;

  function duration(ms) {
    const min = Math.max(1, Math.round(ms / 60000));
    return min < 60 ? t('rec.min', { n: min }) : t('rec.hours', { h: Math.floor(min / 60), n: String(min % 60).padStart(2, '0') });
  }

  // Moves markers (x, y in %) up or down until they no longer cover each other; dx, dy = size of one in %.
  function spread(marks, dx, dy) {
    const done = [];
    for (const m of marks) {
      const free = (y) => y >= 0 && y <= 100 && done.every((d) => Math.abs(d.x - m.x) >= dx || Math.abs(d.y - y) >= dy);
      let y = m.y;
      for (let i = 1; !free(y) && i < 40; i++) y = m.y + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (dy / 2);
      done.push({ ...m, y: free(y) ? y : m.y });
    }
    return done;
  }

  // One line per player; players who share a life total share one.
  function series(state) {
    const { points, outs, ms } = state.recap;
    const list = [];
    for (const p of state.players) {
      const shared = state.settings.sharedLife && p.team;
      const mate = shared && list.find((s) => s.team === p.team);
      if (mate) { mate.players.push(p); continue; }
      const out = outs.find((o) => o.pid === p.id);
      const end = out ? out.t : ms;
      const pts = points.filter((x) => x.life[p.id] !== undefined && x.t <= end).map((x) => [x.t, x.life[p.id]]);
      if (!pts.length) continue; // joined after the end
      list.push({ team: shared ? p.team : null, players: [p], hex: VL.colorHex(state, p.color), pts, end, out: !!out, life: pts[pts.length - 1][1] });
    }
    // The ones still in come last, so they are drawn on top.
    return list.sort((a, b) => (b.out - a.out) || (a.end - b.end));
  }

  const avatar = (state, p, cls = '') => `<span class="rec-av ${cls}" style="--c:${VL.colorHex(state, p.color)}">${VL.avatarSvg(state, p)}</span>`;

  function chart(state) {
    const list = series(state);
    const ms = Math.max(1, state.recap.ms);
    const top = Math.max(10, ...list.flatMap((s) => s.pts.map((x) => x[1])));
    const step = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((n) => top / n <= 5) || 5000;
    const max = Math.ceil(top / step) * step;
    const X = (v) => (v / ms) * 100;
    const Y = (v) => 100 - (Math.max(0, v) / max) * 100;
    const r = (v) => Math.round(v * 100) / 100;
    const ticks = [];
    for (let v = 0; v <= max; v += step) ticks.push(v);
    const min = ms / 60000;
    const every = [1, 2, 5, 10, 15, 20, 30, 60, 120, 240].find((n) => min / n <= 6) || 1440;
    const times = [];
    for (let v = every; v <= min; v += every) times.push(v);
    // Life changes in steps, so the lines do too.
    const line = (s) => s.pts.map(([x, y], i) => (i ? `H${r(X(x))}V${r(Y(y))}` : `M${r(X(x))} ${r(Y(y))}`)).join('') + `H${r(X(s.end))}`;
    const marks = spread(list.map((s) => ({ s, x: X(s.end), y: Y(s.life) })).reverse(), 6, 13);
    return `<div class="rec-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${VL.esc(t('rec.chart'))}">
        ${ticks.map((v) => `<path class="rec-grid" d="M0 ${r(Y(v))}H100"/>`).join('')}
        ${list.filter((s) => !s.out).map((s) => `<path class="rec-area" style="--c:${s.hex}" d="${line(s)}V100H${r(X(s.pts[0][0]))}Z"/>`).join('')}
        ${list.map((s) => `<path class="rec-line${s.out ? '' : ' won'}" style="--c:${s.hex}" d="${line(s)}"/>`).join('')}
      </svg>
      ${ticks.map((v) => `<span class="rec-y" style="top:${pc(Y(v))}">${v}</span>`).join('')}
      ${times.map((v) => `<span class="rec-t" style="left:${pc(X(v * 60000))}">${VL.esc(duration(v * 60000))}</span>`).join('')}
      ${list.map((s) => `<i class="rec-dot" style="--c:${s.hex};left:${pc(X(s.end))};top:${pc(Y(s.life))}"></i>`).join('')}
      ${marks.map(({ s, x, y }) => `<span class="rec-mark${s.out ? '' : ' won'}" style="left:${pc(x)};top:${pc(y)}">${s.players.map((p) => avatar(state, p)).join('')}</span>`).join('')}
    </div>`;
  }

  // Everybody from the winner down, the last one out first. Players who went out together, a shared
  // team and the winning team hold one place.
  function places(state) {
    const win = VL.winner(state);
    const won = (p) => !!win && (win.team ? p.team === win.team : win.players.some((q) => q.id === p.id));
    const rows = state.players.map((p) => ({ p, won: won(p), out: state.recap.outs.find((o) => o.pid === p.id) || null }));
    rows.sort((a, b) => (b.won - a.won) || ((b.out ? b.out.t : Infinity) === (a.out ? a.out.t : Infinity) ? 0 : (b.out ? b.out.t : Infinity) - (a.out ? a.out.t : Infinity)));
    let place = 0;
    rows.forEach((x, i) => {
      const prev = rows[i - 1];
      if (!prev || x.won !== prev.won || (!x.won && (x.out && x.out.t) !== (prev.out && prev.out.t))) place += 1;
      x.place = place;
    });
    return rows;
  }

  function html(state) {
    const rec = state.recap;
    if (!rec) return '';
    const find = (id) => state.players.find((x) => x.id === id);
    const why = (o) => {
      const by = find(o.by);
      return [by ? t('rec.by', { name: by.name }) : '', o.how === 'life' ? (by ? '' : t('rec.life')) : t('rec.' + o.how)].filter(Boolean).join(' · ');
    };
    const row = ({ p, won, out, place }) => `<li class="${won ? 'won' : ''}"><span class="rec-place">${place}</span>${avatar(state, p)}
      <span class="rec-who"><b>${VL.esc(p.name)}</b><small>${VL.esc(out ? why(out) : t('rec.left', { n: p.life }))}</small></span>
      ${out ? `<span class="rec-time">${VL.esc(duration(out.t))}</span>` : ''}</li>`;
    const hit = rec.hit && find(rec.hit.pid);
    const by = rec.hit && find(rec.hit.by);
    return `<section class="rec-card rec-course"><h3>${VL.esc(t('rec.chart'))}</h3>${chart(state)}</section>
      <div class="rec-side">
        <div class="rec-stats">
          <section class="rec-card"><h3>${VL.esc(t('rec.time'))}</h3><b class="rec-big">${VL.esc(duration(rec.ms))}</b></section>
          ${hit ? `<section class="rec-card rec-hit"><h3>${VL.esc(t('rec.hit'))}</h3><div><b class="rec-big">−${rec.hit.n}</b><span class="rec-duel">${by ? `${avatar(state, by)}<i>→</i>` : ''}${avatar(state, hit)}</span></div></section>` : ''}
        </div>
        <section class="rec-card rec-ranks"><h3>${VL.esc(t('rec.places'))}</h3><ol>${places(state).map(row).join('')}</ol></section>
      </div>`;
  }

  const VLRecap = { html, duration, spread, places };
  if (isNode) module.exports = VLRecap; else root.VLRecap = VLRecap;
})(typeof window !== 'undefined' ? window : globalThis);
