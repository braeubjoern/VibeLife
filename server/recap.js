// The course of the running game for the recap after it: life totals over time, who went out when and
// how, and the biggest hit. Kept in state.history; the pages get summary() once a game is won.
'use strict';

const VL = require('../public/common.js');
const { store } = require('./state');

const MERGE_MS = 3000; // life changes within 3 s become one point
const MAX_CHANGES = 2000;
const MAX_POINTS = 2000; // kept in the state
const SENT_POINTS = 150; // sent to the pages

// The clock; tests replace it.
const recap = { now: () => Date.now() };

const lives = () => Object.fromEntries(store.state.players.map((p) => [p.id, p.life]));

// history: { startedAt, endedAt (null while undecided), points: [{ t, life: { [player id]: n } }],
// changes: [score changes that can cost life, as in state.recent], outs: [{ pid, by, how, t }] }; t = ms since the start.
recap.start = () => {
  store.state.history = { startedAt: recap.now(), endedAt: null, points: [{ t: 0, life: lives() }], changes: [], outs: [] };
};

recap.clear = () => { store.state.history = null; };

// The time the server was off does not count (a restored session).
recap.resume = (savedAt) => {
  const h = store.state.history;
  if (!h) return;
  const off = Math.max(0, recap.now() - savedAt);
  h.startedAt += off;
  if (h.endedAt) h.endedAt += off;
};

// recent.js recorded a change, or merged a tap into it.
recap.note = (e) => {
  const h = store.state.history;
  if (!h || (e.kind !== 'life' && e.kind !== 'cmd')) return;
  h.changes = h.changes.filter((x) => x.id !== e.id);
  if (e.delta) h.changes.push({ ...e });
  if (h.changes.length > MAX_CHANGES) h.changes.shift();
};

// These changes were undone.
recap.drop = (entries) => {
  const h = store.state.history;
  if (h) h.changes = h.changes.filter((x) => !entries.some((e) => e.id === x.id));
};

const loss = (e) => (e.kind === 'life' ? Math.max(0, -e.delta) : e.life ? Math.max(0, e.delta) : 0);
// Who dealt it, or null: a player who only counts down their own life does not say why.
const source = (e) => e.src || (e.kind === 'cmd' ? e.from : e.drain ? e.by : null);

// How a player who is out went out: { how: 'concede' | 'cmd' | 'poison' | 'life', by: player id or null }.
function cause(p) {
  const { state } = store;
  const group = VL.teamOf(p, state) || [p];
  if (group.some((q) => q.conceded)) return { how: 'concede', by: null };
  for (const q of group) {
    const from = Object.keys(q.cmd).find((id) => q.cmd[id].some((v) => v >= 21));
    if (from) return { how: 'cmd', by: from };
  }
  if (VL.poisonLethal(p, state)) return { how: 'poison', by: null };
  const last = state.history.changes.findLast((e) => loss(e) > 0 && group.some((q) => q.id === e.pid));
  const by = last ? source(last) : null;
  return { how: 'life', by: group.some((q) => q.id === by) ? null : by };
}

// Compares the state with what is recorded; runs before every broadcast.
recap.track = () => {
  const { state } = store;
  const h = state.history;
  if (!h || state.phase !== 'running') return;
  const won = !!VL.winner(state);
  // After the win only an undo or a correction that reopens the game counts.
  if (won && h.endedAt) return;
  const t = Math.max(0, recap.now() - h.startedAt);
  const life = lives();
  const last = h.points[h.points.length - 1];
  if (JSON.stringify(last.life) !== JSON.stringify(life)) {
    if (h.points.length > 1 && t - last.t < MERGE_MS) last.life = life;
    else h.points.push({ t, life });
    if (h.points.length > MAX_POINTS) h.points = h.points.filter((_, i) => i % 2 === 0 || i === h.points.length - 1);
  }
  const dead = state.players.filter((p) => VL.isDead(p, state));
  h.outs = h.outs.filter((o) => dead.some((p) => p.id === o.pid)); // undone, or back in the game
  for (const p of dead) if (!h.outs.some((o) => o.pid === p.id)) h.outs.push({ pid: p.id, ...cause(p), t });
  h.endedAt = won ? h.startedAt + t : null;
};

// The most life one attack, drain or change cost a player. Corrections by the game master do not count.
function biggestHit(h, known) {
  const hits = new Map();
  for (const e of h.changes) {
    const n = loss(e);
    const by = source(e);
    if (!n || !known(e.pid) || (e.by === 'gm' && !by)) continue;
    const key = `${e.pid}:${e.group || e.id}`;
    const hit = hits.get(key) || { pid: e.pid, by: known(by) ? by : null, n: 0 };
    hit.n += n;
    hits.set(key, hit);
  }
  return [...hits.values()].reduce((a, b) => (a && a.n >= b.n ? a : b), null);
}

// For the pages: { ms, points, outs, hit: { pid, by, n } | null }, or null while no game is won.
recap.summary = () => {
  const h = store.state.history;
  if (!h || !h.endedAt) return null;
  const known = (id) => store.state.players.some((p) => p.id === id);
  const step = Math.ceil(h.points.length / SENT_POINTS);
  return {
    ms: h.endedAt - h.startedAt,
    points: h.points.filter((_, i) => i % step === 0 || i === h.points.length - 1),
    outs: h.outs.filter((o) => known(o.pid)).map((o) => ({ ...o, by: known(o.by) ? o.by : null })),
    hit: biggestHit(h, known),
  };
};

module.exports = recap;
