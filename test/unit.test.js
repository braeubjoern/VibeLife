// Pure helpers shared by server and pages (public/common.js, public/i18n.js, public/avatars.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const VL = require('../public/common.js');
const I18N = require('../public/i18n.js');
const AVATARS = require('../public/avatars.js');

const player = (id, life, cmd = {}, team = null) => ({ id, name: id, life, cmd, team });

test('isDead: 0 life or 21 commander damage from one commander', () => {
  assert.equal(VL.isDead(player('a', 1)), false);
  assert.equal(VL.isDead(player('a', 0)), true);
  assert.equal(VL.isDead(player('a', -3)), true);
  assert.equal(VL.isDead(player('a', 40, { b: [20, 0], c: [20, 0] })), false);
  assert.equal(VL.isDead(player('a', 40, { b: [21, 0] })), true);
  assert.equal(VL.isDead(player('a', 40, { b: [0, 21] })), true, 'second commander counts on its own');
});

test('isDead: 10 poison eliminates, 9 does not', () => {
  assert.equal(VL.isDead({ ...player('a', 40), poison: 9 }), false);
  assert.equal(VL.isDead({ ...player('a', 40), poison: 10 }), true);
  assert.equal(VL.isDead(player('a', 40)), false, 'players from before poison existed');
});

test('isDead: Two-Headed Giant counts the team poison, 15 eliminates the team', () => {
  const st = (pa, pb) => ({ settings: { sharedLife: true }, players: [{ ...player('a', 30, {}, 1), poison: pa }, { ...player('b', 30, {}, 1), poison: pb }] });
  let s = st(8, 7);
  assert.equal(VL.isDead(s.players[0], s), true);
  assert.equal(VL.isDead(s.players[1], s), true);
  s = st(7, 7);
  assert.equal(VL.isDead(s.players[0], s), false);
  s = st(10, 0);
  assert.equal(VL.isDead(s.players[0], s), false, 'in a team the 10 of one player is not enough');
});

test('winner: the other player wins when one has 10 poison', () => {
  const st = { phase: 'running', players: [{ ...player('a', 40), poison: 10 }, player('b', 3)] };
  assert.equal(VL.winner(st).players[0].id, 'b');
});

test('countersHtml: poison, tax per commander, escaped own counters', () => {
  global.I18N = I18N;
  const p = { ...player('a', 40), poison: 10, tax: [4, 2], partner: true, counters: [{ id: 'c1', name: '<b>x', value: 3 }] };
  const html = VL.countersHtml({ settings: {}, players: [p] }, p);
  assert.match(html, /data-k="poison"/);
  assert.match(html, /ctr-row[^"]*lethal/, 'poison at 10 is marked');
  assert.equal((html.match(/data-k="tax"[^>]*data-d="2"/g) || []).length, 2, 'one tax row per commander');
  assert.match(html, /&lt;b&gt;x/);
  assert.doesNotMatch(html, /<b>x/);
  assert.match(html, /class="ctr-del"[^>]*data-id="c1"/);
  const one = VL.countersHtml({ settings: {}, players: [p] }, { ...p, partner: false });
  assert.equal((one.match(/data-k="tax"[^>]*data-d="2"/g) || []).length, 1);
});

test('countersHtml: in Two-Headed Giant the team poison is shown', () => {
  global.I18N = I18N;
  const a = { ...player('a', 30, {}, 1), poison: 6, tax: [0, 0], counters: [] };
  const b = { ...player('b', 30, {}, 1), poison: 9, tax: [0, 0], counters: [] };
  const html = VL.countersHtml({ settings: { sharedLife: true }, players: [a, b] }, a);
  assert.match(html, /15\/15/, 'team total against the limit');
});

test('changeLabel: life, commander damage with name, poison, tax, counter, GM mark, escaped names', () => {
  global.I18N = I18N;
  const a = { ...player('a', 40), counters: [{ id: 'c1', name: '<i>Energy', value: 2 }] };
  const st = { settings: {}, players: [a, player('b', 40)].map((p, i) => (i ? { ...p, name: 'B<en' } : p)) };
  const e = (o) => ({ id: 'x', pid: 'a', by: 'a', at: 0, ...o });
  assert.equal(VL.changeLabel(st, e({ kind: 'life', delta: -5 })), '\u22125');
  assert.equal(VL.changeLabel(st, e({ kind: 'life', delta: 3 })), '+3');
  assert.equal(VL.changeLabel(st, e({ kind: 'cmd', delta: 3, from: 'b', slot: 1 })), '+3 \u2694 B&lt;en');
  assert.equal(VL.changeLabel(st, e({ kind: 'cmd', delta: -1, from: 'b', slot: 2 })), '\u22121 \u2694 B&lt;en\u00b2');
  assert.equal(VL.changeLabel(st, e({ kind: 'poison', delta: 1 })), '+1 \u2620');
  assert.equal(VL.changeLabel(st, e({ kind: 'tax', delta: 2, slot: 1 })), '+2 ' + I18N.t('ctr.taxShort', { v: '' }).trim());
  assert.equal(VL.changeLabel(st, e({ kind: 'ctr', delta: 1, ctrId: 'c1' })), '+1 &lt;i&gt;Energy');
  assert.equal(VL.changeLabel(st, e({ kind: 'life', delta: -2, by: 'gm' })), '\u22122 \u00b7 ' + I18N.t('chg.gm'));
});

test('changeParts: lead, name and GM mark apart, names escaped', () => {
  global.I18N = I18N;
  const st = { settings: {}, players: [player('a', 40), { ...player('b', 40), name: 'B<en' }] };
  const e = (o) => ({ id: 'x', pid: 'a', by: 'a', at: 0, ...o });
  const gm = ' \u00b7 ' + I18N.t('chg.gm');
  assert.deepEqual(VL.changeParts(st, e({ kind: 'life', delta: -5 })), { lead: '\u22125', name: '', gm: '' });
  assert.deepEqual(VL.changeParts(st, e({ kind: 'cmd', delta: 3, from: 'b', slot: 2, by: 'gm' })), { lead: '+3 \u2694', name: 'B&lt;en\u00b2', gm });
  assert.deepEqual(VL.changeParts(st, e({ kind: 'poison', delta: 1 })), { lead: '+1 \u2620', name: '', gm: '' });
});

test('rollText: dice and coin each have their own wording, in both languages', () => {
  global.I18N = I18N;
  const st = { players: [{ id: 'a', name: 'A<na' }] };
  try {
    assert.equal(VL.rollText(st, { kind: 'd20', result: 7, by: 'a' }).line, 'A&lt;na rolled: 7');
    assert.equal(VL.rollText(st, { kind: 'coin', result: 'heads', by: 'a' }).line, 'A&lt;na flipped a coin: Heads');
    assert.equal(VL.rollText(st, { kind: 'd6', result: 2, by: 'gone', name: 'B<en' }).line, 'B&lt;en rolled: 2', 'a player who left keeps the name');
    I18N.setLang('de');
    assert.equal(VL.rollText(st, { kind: 'd6', result: 4, by: 'a' }).line, 'A&lt;na würfelt: 4');
    assert.equal(VL.rollText(st, { kind: 'coin', result: 'tails', by: 'a' }).byHtml, 'A&lt;na wirft eine Münze');
  } finally {
    I18N.setLang('en');
  }
});

test('rollLineHtml: spins first, then shows the result for 5 s, at once without animations', () => {
  global.I18N = I18N;
  const roll = { kind: 'd20', result: 7, by: 'a', at: 10000 };
  const st = { players: [{ id: 'a', name: 'Anna' }], settings: {}, roll };
  const spin = VL.rollLineHtml(st, roll, 10000 + VL.ROLL_SPIN_MS - 1);
  assert.match(spin, /^Anna rolled: <span class="dice-spin">([1-9]|1[0-9]|20)<\/span>$/);
  assert.equal(VL.rollLineHtml(st, roll, 10000 + VL.ROLL_SPIN_MS), 'Anna rolled: 7');
  assert.equal(VL.rollLineHtml(st, roll, 10000 + VL.ROLL_SPIN_MS + 4999), 'Anna rolled: 7');
  assert.equal(VL.rollLineHtml(st, roll, 10000 + VL.ROLL_SPIN_MS + 5000), '');
  assert.equal(VL.rollLineHtml({ ...st, settings: { animations: false } }, roll, 10000), 'Anna rolled: 7');
  assert.equal(VL.rollLineHtml(st, null, 10000), '');
  const coin = VL.rollLineHtml(st, { ...roll, kind: 'coin', result: 'heads' }, 10000);
  assert.match(coin, /<span class="dice-spin">(Heads|Tails)<\/span>$/);
});

test('cmdValue reads first and second commander', () => {
  const p = player('a', 40, { b: [3, 5] });
  assert.equal(VL.cmdValue(p, 'b'), 3);
  assert.equal(VL.cmdValue(p, 'b', 2), 5);
  assert.equal(VL.cmdValue(p, 'c'), 0);
});

test('winner: last side standing, teams count as one side', () => {
  const st = { phase: 'running', players: [player('a', 10), player('b', 0), player('c', 5)] };
  assert.equal(VL.winner(st), null);
  st.players[2].life = 0;
  assert.equal(VL.winner(st).players[0].id, 'a');
  const teams = { phase: 'running', players: [player('a', 10, {}, 1), player('b', 0, {}, 1), player('c', 0)] };
  assert.equal(VL.winner(teams).team, 1);
  assert.equal(VL.winner({ ...st, phase: 'lobby' }), null);
});

test('esc escapes HTML', () => {
  assert.equal(VL.esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

test('textOn picks a readable text colour', () => {
  assert.equal(VL.textOn('#ffffff'), '#111');
  assert.equal(VL.textOn('#000000'), '#fff');
});

test('tableLayout: n seats inside the table, for every shape', () => {
  for (const shape of ['round', 'rect', 'square']) {
    for (let n = 1; n <= 8; n++) {
      const seats = VL.tableLayout(shape, n);
      assert.equal(seats.length, n, `${shape} ${n}`);
      for (const s of seats) assert.ok(s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1, `${shape} ${n} ${JSON.stringify(s)}`);
    }
  }
});

test('orderFrom starts with the given player and keeps the seat order', () => {
  const table = { seats: VL.tableLayout('round', 4).map((s, i) => ({ ...s, pid: 'p' + i })) };
  const all = VL.orderFrom({ table }, 'p0');
  assert.equal(all.length, 4);
  const from2 = VL.orderFrom({ table }, all[2]);
  assert.deepEqual(from2, [...all.slice(2), ...all.slice(0, 2)]);
});

test('fmtTime formats minutes, overtime with +', () => {
  assert.equal(VL.fmtTime(65000), '1:05');
  assert.equal(VL.fmtTime(-5000), '+0:05', 'overtime');
});

test('translations: English and German have the same keys and placeholders', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/i18n.js'), 'utf8');
  const keys = (lang) => {
    const out = new Map();
    const re = /^\s*'([^']+)':\s*(['"`])((?:\\.|(?!\2).)*)\2/gm;
    const block = src.slice(src.indexOf(`const ${lang} = {`), src.indexOf('};', src.indexOf(`const ${lang} = {`)));
    for (const m of block.matchAll(re)) out.set(m[1], [...m[3].matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join());
    return out;
  };
  const en = keys('en'), de = keys('de');
  assert.ok(en.size > 100, 'parsed English keys');
  assert.deepEqual([...en.keys()].filter((k) => !de.has(k)), [], 'missing in German');
  assert.deepEqual([...de.keys()].filter((k) => !en.has(k)), [], 'missing in English');
  for (const [k, ph] of en) assert.equal(de.get(k), ph, `placeholders of ${k}`);
  assert.deepEqual(I18N.ids, ['en', 'de']);
});

test('every translation key used in the pages exists', () => {
  const pub = path.join(__dirname, '../public');
  const used = new Set();
  for (const f of fs.readdirSync(pub).filter((f) => /\.(html|js)$/.test(f) && f !== 'i18n.js')) {
    const s = fs.readFileSync(path.join(pub, f), 'utf8');
    for (const m of s.matchAll(/data-i18n(?:-html|-placeholder|-title|-aria)?="([^"]+)"/g)) used.add(m[1]);
    for (const m of s.matchAll(/\bt\('([a-zA-Z]+\.[a-zA-Z0-9.]+)'/g)) used.add(m[1]);
  }
  const missing = [...used].filter((k) => I18N.t(k) === k);
  assert.deepEqual(missing, []);
});

test('avatars: 200 animal + thing and 100 fantasy combinations, each one a name in English and German', () => {
  assert.equal(AVATARS.ids.length, 300);
  assert.equal(new Set(AVATARS.ids).size, 300);
  assert.equal(AVATARS.classes.length, 40);
  assert.equal(AVATARS.ids.filter((id) => AVATARS.classes.some((c) => id.endsWith('-' + c.id))).length, 100);
  for (const c of AVATARS.classes) {
    const n = AVATARS.ids.filter((id) => id.endsWith('-' + c.id)).length;
    assert.ok(n >= 2 && n <= 3, `${c.id}: two or three animals, not ${n}`);
  }
  for (const lang of ['en', 'de']) {
    const names = AVATARS.ids.map((id) => AVATARS.name(id, lang));
    assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 300, `${lang} names are unique`);
    for (const [i, n] of names.entries()) {
      assert.ok(Array.from(n).length <= 28, n);
      assert.equal(AVATARS.byName(n.toUpperCase()), AVATARS.ids[i], `${n} leads back to its avatar`);
    }
  }
  assert.equal(AVATARS.name('parrot-umbrella', 'en'), 'Umbrella Parrot');
  assert.equal(AVATARS.name('parrot-umbrella', 'de'), 'Papagei unter Regenschirm');
  assert.equal(AVATARS.name('turkey-bathtub', 'de'), 'Truthahn in Badewanne');
  assert.equal(AVATARS.name('snail-trombone', 'de'), 'Schnecke mit Posaune');
  assert.equal(AVATARS.name('otter-lantern', 'de'), '', 'only the drawn combinations exist');
  assert.equal(AVATARS.name('cow-necromancer', 'en'), 'Necromancer Cow');
  assert.equal(AVATARS.name('cow-necromancer', 'de'), 'Nekromanten-Kuh');
  assert.equal(AVATARS.name('mosquito-warrior', 'en'), 'Warrior Mosquito');
  assert.equal(AVATARS.name('mosquito-warrior', 'de'), 'Krieger-Moskito');
  assert.equal(AVATARS.byName('Somebody'), null);
  for (const id of AVATARS.ids) {
    assert.match(AVATARS.svg(id), /^<svg [^>]*viewBox="0 0 100 100"/);
    assert.doesNotMatch(AVATARS.svg(id), /NaN|undefined/, id);
    const hurt = AVATARS.svg(id, { hurt: true });
    assert.match(hurt, /^<svg [^>]*viewBox="0 0 100 100"/);
    assert.doesNotMatch(hurt, /NaN|undefined/, id + ' hurt');
    assert.notEqual(hurt, AVATARS.svg(id), `${id} has a hurt picture`);
  }
  assert.match(AVATARS.sketch('woodpecker-hairbrush'), /url\(#vl-pencil\)/);
  assert.equal(AVATARS.sketch('otter-lantern'), '');
});

test('hurt avatar below 30 % of the starting life, only while the game runs', () => {
  const st = (phase, life, startingLife = 40) => ({ phase, settings: { startingLife } , players: [] , p: { life, avatar: 'cow-necromancer' } });
  assert.equal(VL.isHurt(st('running', 12).p, st('running', 12)), false, '30 % exactly is not below');
  assert.equal(VL.isHurt(st('running', 11).p, st('running', 11)), true);
  assert.equal(VL.isHurt(st('running', 0).p, st('running', 0)), true);
  assert.equal(VL.isHurt(st('running', 5, 20).p, st('running', 5, 20)), true);
  assert.equal(VL.isHurt(st('running', 6, 20).p, st('running', 6, 20)), false);
  assert.equal(VL.isHurt(st('lobby', 5).p, st('lobby', 5)), false, 'not in the lobby');
  const s = st('running', 3);
  assert.equal(VL.avatarSvg(s, s.p), AVATARS.svg('cow-necromancer', { hurt: true }));
  s.p.life = 30;
  assert.equal(VL.avatarSvg(s, s.p), AVATARS.svg('cow-necromancer'));
});

test('random pick: the name and its avatar belong together, taken ones are left out', () => {
  const takenAv = AVATARS.ids.slice(0, 190);
  for (let i = 0; i < 50; i++) {
    const { name, avatar } = VL.randomPick('de', [], takenAv);
    assert.equal(AVATARS.name(avatar, 'de'), name);
    assert.ok(!takenAv.includes(avatar));
  }
  const choice = VL.randomAvatars(16, ['parrot-umbrella']);
  assert.equal(new Set(choice).size, 16);
  assert.ok(!choice.includes('parrot-umbrella'));
});

test('license notices are up to date with the installed dependencies', () => {
  const { execFileSync } = require('child_process');
  execFileSync(process.execPath, [path.join(__dirname, '../scripts/licenses.mjs'), '--check'], { stdio: 'pipe' });
  const data = require('../public/licenses.json');
  assert.equal(data.app.version, require('../package.json').version);
  for (const dep of Object.keys(require('../package.json').dependencies)) {
    assert.ok(data.components.some((c) => c.name === dep), `${dep} listed`);
  }
  assert.ok(data.components.every((c) => c.license), 'every component has a license');
});

test('random default names: animal with an object or a fantasy class, fit the limit, avoid taken names', () => {
  for (const lang of ['en', 'de']) {
    for (let i = 0; i < 300; i++) {
      const n = VL.randomName(lang);
      assert.ok(Array.from(n).length <= 28, n);
      assert.match(n, lang === 'de' ? /^(\S+ (mit|in|auf|unter) \S+|\S+-\S+)$/ : /^\S+ \S+$/);
    }
  }
  const taken = [];
  for (let i = 0; i < 8; i++) taken.push(VL.randomName('en', taken));
  assert.equal(new Set(taken.map((n) => n.toLowerCase())).size, 8);
  assert.equal(VL.randomName('xx').split(' ').length, 2, 'unknown language falls back to English');
});

test('direct attack: opponents, form limits, block maths, texts', () => {
  global.I18N = I18N;
  I18N.setLang('en');
  const pl = (id, team = null, partner = false) => ({ id, name: id === 'b' ? '<b>Ben</b>' : id, life: 40, cmd: {}, team, partner, color: 'red' });
  const st = (players, settings = {}) => ({ players, palette: [{ id: 'red', hex: '#c00' }], settings: { sharedLife: false, cmdAffectsLife: true, ...settings }, attacks: [] });
  const a = pl('a', 1), b = pl('b', 1), c = pl('c', 2), d = pl('d');

  // Opponents: everybody else; in Two-Headed Giant not the team mate.
  assert.deepEqual(VL.attackTargets(st([a, b, c, d]), a).map((o) => o.id), ['b', 'c', 'd']);
  assert.deepEqual(VL.attackTargets(st([a, b, c, d], { sharedLife: true }), a).map((o) => o.id), ['c', 'd']);
  assert.deepEqual(VL.attackTargets(st([a, b, c, d], { sharedLife: true }), d).map((o) => o.id), ['a', 'b', 'c']);

  // Form: the only opponent is preselected, values stay in range, slot 2 needs two commanders.
  const two = st([a, c]);
  assert.deepEqual(VL.attackForm(two, a, {}), { to: 'c', dmg: 1, cmd: 0, slot: 1, err: '' });
  assert.equal(VL.attackForm(st([a, b, c]), a, {}).to, null, 'no preselection with several opponents');
  assert.equal(VL.attackForm(st([a, b, c], { sharedLife: true }), a, { to: 'b' }).to, 'c', 'a team mate is not kept');
  assert.deepEqual(VL.attackForm(two, a, { to: 'c', dmg: 120, cmd: 200, slot: 2 }), { to: 'c', dmg: 99, cmd: 99, slot: 1, err: '' });
  assert.deepEqual(VL.attackForm(two, a, { to: 'c', dmg: 0, cmd: -1 }), { to: 'c', dmg: 1, cmd: 0, slot: 1, err: '' });
  assert.equal(VL.attackForm(two, { ...a, partner: true }, { slot: 2, cmd: 1 }).slot, 2);
  assert.equal(VL.attackForm(two, { ...a, partner: true }, { slot: 2, cmd: 0 }).slot, 1, 'slot 2 needs a commander part');
  // Eliminated players cannot be attacked.
  assert.deepEqual(VL.attackTargets(st([a, { ...b, life: 0 }, c]), a).map((o) => o.id), ['c']);
  assert.deepEqual(VL.attackTargets(st([a, b, { ...c, poison: 10 }]), a).map((o) => o.id), ['b']);

  // Block: limits and what the confirm costs, with and without "commander damage subtracts life".
  const at = { id: 'x', from: 'a', to: 'b', dmg: 7, cmd: 3, slot: 1 };
  assert.deepEqual(VL.blockForm(at, { block: 9, blockCmd: 9 }), { block: 4, blockCmd: 3, err: '' });
  assert.deepEqual(VL.blockForm(at, { block: -1 }), { block: 0, blockCmd: 0, err: '' });
  assert.deepEqual(VL.blockLoss(st([a, b]), at, { block: 1, blockCmd: 1 }), { life: 5, cmd: 2 });
  assert.deepEqual(VL.blockLoss(st([a, b], { cmdAffectsLife: false }), at, { block: 1, blockCmd: 1 }), { life: 3, cmd: 2 });
  assert.deepEqual(VL.blockLoss(st([a, b]), at, { block: 4, blockCmd: 3 }), { life: 0, cmd: 0 });

  // Texts: the confirm button, the line, names escaped.
  const s = st([a, b]);
  const html = VL.blockDialogHtml(s, at, { block: 1, blockCmd: 1 });
  assert.match(html, /Confirm: −5 life \+2 commander damage/);
  assert.match(html, />a attacks you: 7 damage, 3 of it commander damage\.</);
  assert.match(VL.blockDialogHtml(s, { ...at, from: 'b', to: 'a' }, {}), />&lt;b&gt;Ben&lt;\/b&gt; attacks you/, 'the attacker name is escaped');
  assert.match(VL.blockDialogHtml(s, at, { block: 4, blockCmd: 3 }), />Confirm: no damage</, 'everything blocked');
  assert.doesNotMatch(VL.blockDialogHtml(s, at, {}), /data-blk-act="undo"/, 'no undo by default');
  assert.match(VL.blockDialogHtml(s, at, {}, 'data-act="blk"', { undo: true }), /<button[^>]*data-act="blk"[^>]*data-blk-act="undo">↶ Undo</, 'undo on request');
  assert.equal(VL.attackGone(s, { error: 'err.notPossible' }, 'zzz'), true, 'attack no longer open');
  assert.equal(VL.attackGone({ ...s, attacks: [at] }, { error: 'err.notPossible' }, at.id), false, 'still open: report it');
  assert.equal(VL.attackGone(s, { error: 'err.noAdmin' }, 'zzz'), false, 'other errors are reported');
  assert.match(VL.blockDialogHtml(st([a, b], { cmdAffectsLife: false }), at, { block: 4, blockCmd: 1 }), />Confirm: \+2 commander damage</);
  assert.match(VL.blockDialogHtml(s, at, { block: 0, blockCmd: 3 }), />Confirm: −4 life</, 'no commander part at 0');
  assert.doesNotMatch(VL.blockDialogHtml(s, { ...at, cmd: 0 }, {}), /data-blk="blockCmd"/);
  assert.doesNotMatch(VL.blockDialogHtml(s, { ...at, cmd: 7 }, {}), /data-blk="block"/);
  assert.deepEqual(VL.attackResult(st([{ ...a, life: 40 }, { ...b, life: 20, cmd: { a: [2, 0] } }]), at), ['<b>Ben</b>: 20 → 13 life', 'Commander damage from a: 2 → 5']);
  assert.deepEqual(VL.attackResult(st([a, { ...b, cmd: {} }], { cmdAffectsLife: false }), { ...at, dmg: 3 }), ['Commander damage from a: 0 → 3'], 'no life line when no life is lost');
  assert.equal(VL.attackLine(s, at), '⚔ a → &lt;b&gt;Ben&lt;/b&gt;: 7 (3 commander)');
  assert.equal(VL.attackLine(s, { ...at, cmd: 0 }, 'to'), '⚔ &lt;b&gt;Ben&lt;/b&gt;: 7');
  assert.equal(VL.attackLine(s, { ...at, slot: 2 }, 'from'), '⚔ a: 7 (3 from commander 2)');
  assert.doesNotMatch(VL.attackSheetHtml(s, a, {}), /<b>Ben/, 'the opponent chip is escaped');
  assert.match(VL.attackSheetHtml(st([a, b, c]), a, {}), /data-atk-act="send" disabled/, 'Attack waits for an opponent');
  assert.doesNotMatch(VL.attackSheetHtml(s, { ...a, partner: true }, { cmd: 0 }), /data-atk-slot/);
  assert.match(VL.attackSheetHtml(s, { ...a, partner: true }, { dmg: 3, cmd: 1 }), /data-atk-slot="2"/);
});

test('recap: duration, marker positions, places and escaped names', () => {
  const R = require('../public/recap.js');
  I18N.setLang('en');
  assert.equal(R.duration(20000), '1 min');
  assert.equal(R.duration(59 * 60000), '59 min');
  assert.equal(R.duration(125 * 60000), '2:05 h');
  const ys = R.spread([{ x: 50, y: 0 }, { x: 50, y: 0 }, { x: 52, y: 0 }, { x: 90, y: 0 }], 6, 13).map((m) => m.y);
  assert.deepEqual(ys, [0, 13, 26, 0], 'markers on the same spot move apart, inside the chart');
  const player = (id, name) => ({ id, name, color: 'red', team: 0 });
  const state = {
    settings: { sharedLife: false }, palette: [], players: [player('a', '<b>A'), player('b', 'B')],
    recap: { ms: 60000, points: [{ t: 0, life: { a: 40, b: 40 } }, { t: 30000, life: { a: 40, b: 0 } }], outs: [{ pid: 'b', by: 'a', how: 'cmd', t: 30000 }], hit: { pid: 'b', by: 'a', n: 40 } },
  };
  const html = R.html(state);
  assert.doesNotMatch(html, /<b><b>A/);
  assert.match(html, /by &lt;b&gt;A · commander/);
  assert.equal((html.match(/class="rec-line/g) || []).length, 2);
  assert.equal(R.html({ ...state, recap: null }), '');
  // Two go out together: they share a place, the next one down follows.
  const four = { ...state, phase: 'running', players: ['a', 'b', 'c', 'd'].map((id) => ({ ...player(id, id), life: id === 'a' ? 9 : 0, cmd: {}, poison: 0 })),
    recap: { ...state.recap, outs: [{ pid: 'd', t: 1 }, { pid: 'b', t: 5 }, { pid: 'c', t: 5 }] } };
  assert.deepEqual(R.places(four).map((x) => [x.p.id, x.place]), [['a', 1], ['b', 2], ['c', 2], ['d', 3]]);
});
