// The last score changes (state.recent, newest last): shown on the dashboard, and the player's own
// latest change can be undone from the phone. game.js records every change of life, commander damage,
// poison, commander tax and own counters that an actor (a player id or 'gm') made.
'use strict';

const crypto = require('crypto');
const VL = require('../public/common.js');
const { store } = require('./state');
const recap = require('./recap');

const MERGE_MS = 3000; // taps of the same kind on the same target by the same actor merge into one entry
const KEEP = 20; // older changes than these are dropped once they can no longer be undone
const MAX = 400; // limit for a flood of changes
const UNDO_MS = 10000;

// The clock; tests replace it.
const recent = { now: () => Date.now() };

const sameTarget = (e, c) => e.pid === c.pid && e.kind === c.kind && e.from === c.from && e.slot === c.slot
  && e.ctrId === c.ctrId && e.by === c.by && e.life === c.life && e.group === c.group;

// change: { pid, kind: 'life'|'cmd'|'poison'|'tax'|'ctr', delta, from?, slot?, ctrId?, life?, group?, drain?, src?, by }
// src = the attacker, when a direct attack cost the life.
// group = the changes of one answered direct attack or one "each opponent loses life" (drain: true): they
// never merge with other taps and are undone together.
// delta = what was actually applied; life (commander damage only) = whether it changed life too.
recent.record = (change) => {
  if (!change.delta) return;
  const list = store.state.recent;
  const now = recent.now();
  // Merge into the newest entry for the same player, even if other players' changes came after it
  // (interleaved taps). Someone else's change to this player in between is newer, so it splits.
  let i = list.length - 1;
  while (i >= 0 && list[i].pid !== change.pid) i--;
  const last = list[i];
  if (last && sameTarget(last, change) && now - last.at <= MERGE_MS) {
    list.splice(i, 1);
    last.delta += change.delta;
    last.at = now;
    recap.note(last);
    if (last.delta) list.push(last); // moved to the end: the list stays in time order; 0 (−1 then +1) drops it
    return;
  }
  const e = { id: crypto.randomBytes(4).toString('hex'), pid: change.pid, kind: change.kind, delta: change.delta, by: change.by, at: now };
  for (const k of ['from', 'slot', 'ctrId', 'life', 'group', 'drain', 'src']) if (change[k] !== undefined) e[k] = change[k];
  list.push(e);
  recap.note(e);
  // 1 s more than Undo allows: the changes of one group are a few milliseconds apart.
  while (list.length > KEEP && now - list[0].at > UNDO_MS + 1000) list.shift();
  // Only whole groups go, so Undo never takes back half of one.
  if (list.length > MAX) {
    const { id, group } = list[0];
    store.state.recent = list.filter((x) => (group ? x.group !== group : x.id !== id));
  }
};

// Reverts the player's newest change to their own scores, or their newest drain of the opponents (not
// older than 10 s), and removes it, with all changes of its group.
// The reversal goes through game.js without an actor, so it records nothing itself.
recent.undo = (pid) => {
  const list = store.state.recent;
  const now = recent.now();
  let i = list.length - 1;
  while (i >= 0 && !VL.canUndo(list[i], pid)) i--;
  if (i < 0 || now - list[i].at > UNDO_MS) return false;
  const game = require('./game'); // required here: game.js requires this module
  const e = list[i];
  const gone = e.group ? list.filter((x) => x.group === e.group && VL.canUndo(x, pid)) : [e];
  store.state.recent = list.filter((x) => !gone.includes(x));
  recap.drop(gone);
  let reverted = false;
  for (const x of gone.reverse()) if (game.revert(x)) reverted = true;
  return reverted;
};

// Drops the changes that name a removed player.
recent.forget = (pid) => {
  store.state.recent = store.state.recent.filter((e) => e.pid !== pid && e.from !== pid && e.by !== pid);
};

recent.clear = () => { store.state.recent = []; };

module.exports = recent;
