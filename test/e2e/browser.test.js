// Browser tests (Playwright, Chromium): console, dashboard and phones as people use them.
// Needs the browser once: npx playwright install chromium
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const VL = require('../../public/common.js');
const { startServer, PIN, admin, call, nextState, joinPlayers, COLORS, AVATARS } = require('../helpers');

let chromium, devices;
try {
  ({ chromium, devices } = require('playwright'));
} catch {
  /* not installed: the tests are skipped */
}
const skip = !chromium && 'playwright is not installed (npm install, npx playwright install chromium)';

let browser, srv, errors, contexts;
before(async () => {
  if (skip) return;
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
});
after(async () => { if (browser) await browser.close(); });

// Every test gets its own server and browser contexts, so the order of the tests doesn't matter.
// run(fn): setup, fn, then close the pages before the server stops, and check for page errors.
async function run(fn) {
  srv = await startServer();
  errors = [];
  contexts = [];
  try {
    await fn();
  } finally {
    for (const c of contexts) await c.close();
    await srv.stop();
  }
  assert.deepEqual(errors, [], 'no script errors or CSP violations in the pages');
}

async function page(name, options = {}) {
  const ctx = await browser.newContext(options);
  contexts.push(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  return p;
}
const phone = (name) => page(name, { ...devices['iPhone 13'] });

async function console_() {
  const p = await page('console', { viewport: { width: 1300, height: 900 } });
  await p.goto(srv.url + '/admin');
  await p.fill('#pinInput', PIN);
  await p.press('#pinInput', 'Enter');
  await p.waitForSelector('#adminView:not(.hidden)');
  return p;
}

async function join(p, name) {
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', name);
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('#waitScreen:not(.hidden)');
}

const start = async (gm) => gm.click('[data-act="0"]');

// Page position and size of elements from the layout (offset*), so transforms such as the
// :active scale of a pressed button do not count as movement.
const layoutBoxes = (p, selectors) => p.evaluate((qs) => qs.map((q) => {
  let e = document.querySelector(q);
  const box = { w: e.offsetWidth, h: e.offsetHeight, x: 0, y: 0 };
  for (; e; e = e.offsetParent) { box.x += e.offsetLeft; box.y += e.offsetTop; }
  return box;
}), selectors);

test('a full game: join, start, life and commander damage, dashboard, winner', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  const xss = '<img src=x onerror=__xss=1>'; // fits the 28 characters of a name
  const ps = [];
  for (const n of ['Anna', xss, 'Chris']) { const p = await phone(n); await join(p, n); ps.push(p); }
  await dash.waitForFunction((n) => document.querySelector('#lobbyList').textContent.includes(n), xss);

  await start(gm);
  for (const p of ps) await p.waitForSelector('#gameScreen:not(.hidden)');
  assert.equal(await ps[0].textContent('#gLife'), '40');
  await ps[0].click('.lbtn[data-d="-5"]');
  await ps[0].click('.lbtn[data-d="-1"]');
  await ps[0].locator('.cbtn[data-d="1"]').first().click();
  await ps[0].waitForFunction(() => document.querySelector('#gLife').textContent === '33');
  await dash.waitForFunction(() => document.body.textContent.includes('33'));

  for (const p of ps.slice(1)) for (let k = 0; k < 8; k++) await p.click('.lbtn[data-d="-5"]');
  await dash.waitForFunction(() => document.body.textContent.includes('Anna') && document.querySelector('#winner:not(.hidden), .win-chip'));

  for (const p of [dash, gm, ...ps]) assert.equal(await p.evaluate(() => window.__xss), undefined, 'name is shown as text');
}));

test('device switch via the claim QR code', { skip }, () => run(async () => {
  const gm = await console_();
  const old = await phone('old');
  await join(old, 'Anna');
  await join(await phone('other'), 'Ben');
  await start(gm);
  await old.waitForSelector('#gameScreen:not(.hidden)');
  await gm.click('[data-claim] >> nth=0');
  await gm.waitForSelector('#claimModal:not(.hidden)');
  const url = (await gm.textContent('#claimUrl')).replace(/^http:\/\/[^/]+/, srv.url);
  const fresh = await phone('new');
  await fresh.goto(url);
  await fresh.waitForSelector('#gameScreen:not(.hidden)');
  assert.match(await fresh.textContent('#gName'), /Anna/);
  await old.waitForSelector('#noticeScreen:not(.hidden)');
}));

test('two commanders: the switch adds a second counter for opponents', { skip }, () => run(async () => {
  const gm = await console_();
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await ben.check('#waitScreen .partner-toggle');
  await start(gm);
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  await anna.waitForSelector('.cmd-row.partner');
  await anna.locator('.cbtn[data-slot="2"][data-d="1"]').first().click();
  await anna.waitForFunction(() => document.querySelector('#gLife').textContent === '39');
}));

test('shared phone: the table shows one panel per player', { skip }, () => run(async () => {
  const gm = await console_();
  const p = await phone('shared');
  await join(p, 'Anna');
  // A phone starts with one player; another one can be added right there.
  await p.waitForSelector('#waitScreen .seat-add:not(.hidden)');
  // Anna adds a second player: /play becomes the table, the new seat joins on its own page.
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  // Back to the table: Anna waits, the new seat can join.
  await p.click('#seatBar a');
  await p.waitForSelector('.seat:nth-child(1)[data-mode="wait"]');
  assert.equal(await p.$$eval('.seat', (s) => s.length), 2);
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  assert.match(await p.textContent('#seatBarText'), /2/);
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  assert.equal(await p.textContent('.seat:nth-child(2) .seat-name'), 'Ben');

  await start(gm);
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  await p.click('.seat:nth-child(2) .lbtn[data-d="-5"]');
  await p.waitForSelector('.seat:nth-child(2) .g-life:text("35")');
  assert.equal(await p.textContent('.seat:nth-child(1) .g-life'), '40');
  // Nothing to scroll in the game: every panel fits.
  for (const fit of await p.$$eval('.seat-body', (els) => els.map((e) => e.scrollHeight <= e.clientHeight + 1))) assert.ok(fit);

  // Commander damage opens inside the panel; it costs life by default.
  await p.click('.seat:nth-child(1) [data-act="cmd"]');
  await p.click('.seat:nth-child(1) .seat-ov .cbtn[data-d="1"]');
  await p.waitForSelector('.seat:nth-child(1) .g-life:text("39")');
  assert.equal(await p.textContent('.seat:nth-child(1) .seat-ov .cmd-val'), '1');
  // Own counters in the same sheet: typing survives an update from elsewhere, Enter adds,
  // an error shows in the sheet and keeps it open.
  await p.fill('.seat:nth-child(1) .ctr-input', 'Energy');
  const anna = await gm.$eval('[data-name]', (el) => el.dataset.name);
  await gm.click(`[data-toggle="${anna}"]`);
  await gm.click(`[data-ctr="poison|${anna}||1"]`);
  await p.waitForSelector('.seat:nth-child(1) .seat-ov .ctr-row:first-child .cmd-val:text("1")');
  assert.equal(await p.inputValue('.seat:nth-child(1) .ctr-input'), 'Energy', 'typed text kept');
  await p.press('.seat:nth-child(1) .ctr-input', 'Enter');
  await p.waitForSelector('.seat:nth-child(1) .seat-ov .ctr-row:has-text("Energy")');
  await p.fill('.seat:nth-child(1) .ctr-input', '   ');
  await p.press('.seat:nth-child(1) .ctr-input', 'Enter');
  await p.waitForSelector('.seat:nth-child(1) .seat-ov .ctr-err:not(:empty)');
  assert.equal(await p.isVisible('.seat:nth-child(1) .sheet-close'), true, 'the sheet stays open');
  await p.click('.seat:nth-child(1) .sheet-close');
  assert.equal(await p.isVisible('.seat:nth-child(1) .seat-ov'), false);

  // ⟲ turns one panel only, and stays after a reload.
  await p.click('.seat:nth-child(2) .seat-flip');
  assert.deepEqual(await p.$$eval('.seat', (s) => s.map((e) => e.classList.contains('rot'))), [false, true]);
  await p.reload();
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  assert.deepEqual(await p.$$eval('.seat', (s) => s.map((e) => e.classList.contains('rot'))), [false, true]);
}));

test('markers: Monarch and Initiative on phone, dashboard and console', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await start(gm);
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  await ben.waitForSelector('#gameScreen:not(.hidden)');
  const tileHas = (name, sym) => dash.waitForFunction(([n, s]) => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === n);
    const mk = tile && tile.querySelector('.tile-mk');
    return s === '' ? !mk : !!mk && mk.textContent.includes(s);
  }, [name, sym]);

  // Anna takes the Monarch: chip on, badge on her tile.
  await anna.click('.mk-chip[data-mk="monarch"]');
  await anna.waitForSelector('.mk-chip[data-mk="monarch"].on');
  await tileHas('Anna', '👑');
  assert.match(await dash.$eval('.tile-mk', (e) => e.textContent), /Monarch/, 'the marker pill carries its label');
  // Ben takes it: the badge moves.
  await ben.click('.mk-chip[data-mk="monarch"]');
  await ben.waitForSelector('.mk-chip[data-mk="monarch"].on');
  await tileHas('Ben', '👑');
  await tileHas('Anna', '');
  await anna.waitForSelector('.mk-chip[data-mk="monarch"]:not(.on)');
  // Tapping again gives it back to nobody.
  await ben.click('.mk-chip[data-mk="monarch"]');
  await tileHas('Ben', '');
  // The console gives the Initiative to Anna; clicking her chip again clears it.
  const aid = await gm.$eval('[data-name]', (el) => el.dataset.name);
  await gm.click(`[data-toggle="${aid}"]`);
  await gm.click(`[data-admk="initiative|${aid}"]`);
  await anna.waitForSelector('.mk-chip[data-mk="initiative"].on');
  await tileHas('Anna', '🏰');
  await gm.waitForSelector(`[data-admk="initiative|${aid}"].on`);
  await gm.click(`[data-admk="initiative|${aid}"]`);
  await anna.waitForSelector('.mk-chip[data-mk="initiative"]:not(.on)');
  await tileHas('Anna', '');
}));

test('markers: the seat sheet of a shared phone has the chips', { skip }, () => run(async () => {
  const gm = await console_();
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const p = await phone('shared');
  await join(p, 'Anna');
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.click('#seatBar a');
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  await start(gm);
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  await p.click('.seat:nth-child(2) [data-act="cmd"]');
  await p.click('.seat:nth-child(2) .seat-ov .mk-chip[data-mk="initiative"]');
  await p.waitForSelector('.seat:nth-child(2) .seat-ov .mk-chip[data-mk="initiative"].on');
  await dash.waitForFunction(() => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === 'Ben');
    return tile && /🏰/.test((tile.querySelector('.tile-mk') || {}).textContent || '');
  });
}));

test('changes: the dashboard shows what changed, the phone can undo', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await start(gm);
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  await ben.waitForSelector('#gameScreen:not(.hidden)');
  const badge = (name) => dash.evaluate((n) => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === n);
    const b = tile && tile.querySelector('.tile-chg');
    return b ? b.textContent.trim() : null;
  }, name);
  const badgeIs = (name, text) => dash.waitForFunction(([n, x]) => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === n);
    const b = tile && tile.querySelector('.tile-chg');
    return x === null ? !b : !!b && b.textContent.trim() === x;
  }, [name, text]);

  assert.equal(await anna.isVisible('#undoBtn'), false, 'nothing to undo yet');
  const boxes = () => layoutBoxes(anna, ['.lbtn[data-d="-1"]', '.lbtn[data-d="5"]', '#gMk']);
  const before = await boxes();
  for (let i = 0; i < 3; i++) await anna.click('.lbtn[data-d="-1"]');
  await badgeIs('Anna', '\u22123'); // three taps merge into one change
  // The badge never covers the life number (it sits beside it).
  const overlap = await dash.evaluate(() => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === 'Anna');
    const r = (el) => { const g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect(); };
    const c = tile.querySelector('.tile-chg').getBoundingClientRect();
    const l = r(tile.querySelector('.life'));
    const tb = tile.getBoundingClientRect();
    return { hit: !(c.right <= l.left || l.right <= c.left || c.bottom <= l.top || l.bottom <= c.top), inside: c.right <= tb.right && c.left >= tb.left };
  });
  assert.equal(overlap.hit, false, 'change badge does not overlap the life number');
  assert.equal(overlap.inside, true, 'change badge stays inside the tile');
  const narrow = await dash.evaluate(() => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === 'Anna');
    return { name: tile.querySelector('.tile-name').getBoundingClientRect().width, title: tile.querySelector('.tile-chg').title };
  });
  assert.ok(narrow.name > 30, 'the name keeps its width');
  assert.equal(narrow.title, '\u22123', 'the full label is the title');
  assert.equal(await badge('Ben'), null);
  await anna.waitForSelector('#undoBtn:not(.off)');
  assert.deepEqual(await boxes(), before, 'life buttons and markers do not move when the undo button appears');
  assert.equal(await ben.isVisible('#undoBtn'), false, 'only the player who changed it can undo');
  // The badge goes away on its own after 4 s.
  await badgeIs('Anna', null);

  // Undo: life is back, the button is gone.
  await anna.click('.lbtn[data-d="-5"]');
  await badgeIs('Anna', '\u22125');
  await anna.click('#undoBtn');
  await anna.waitForSelector('#gLife:text("37")');
  await anna.waitForSelector('#undoBtn', { state: 'hidden' });
  assert.deepEqual(await boxes(), before, 'nor when it disappears');
  assert.equal(await anna.$eval('#undoBtn', (b) => getComputedStyle(b).visibility), 'hidden', 'hidden means not clickable or focusable');
  await badgeIs('Anna', null);

  // The console's change carries the GM mark and cannot be undone by the player.
  const aid = await gm.$eval('[data-name]', (el) => el.dataset.name);
  await gm.click(`[data-toggle="${aid}"]`);
  await gm.click(`[data-life="${aid}|-1"]`);
  await badgeIs('Anna', '\u22121 \u00b7 GM');
  assert.equal(await anna.isVisible('#undoBtn'), false);
}));

test('dashboard with 8 players: names stay, pills fit, markers go icon-only, the GM mark shows', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1280, height: 720 } });
  const players = await joinPlayers(srv, 8);
  const gm = await admin(srv);
  await call(gm, 'admin:start', {});
  await dash.goto(srv.url + '/dash');
  const startBadge = '.tile:has(.badge:not(.tile-mk):not(.turn)) ';
  await dash.waitForSelector(startBadge + '.tile-name', { timeout: 15000 });
  const sid = await dash.$eval(startBadge.trim(), (t) => t.dataset.id);
  await call(gm, 'admin:marker', { kind: 'monarch', id: sid });
  await call(gm, 'admin:marker', { kind: 'initiative', id: sid });
  await call(gm, 'admin:life', { id: sid, delta: -2 });
  const other = players.find((p) => p.id !== sid).id;
  await call(gm, 'admin:cmd', { id: other, fromId: sid, delta: 1, slot: 1 });
  await dash.waitForFunction(() => document.querySelectorAll('.tile-chg').length === 2 && document.querySelector('.tile-mk'));
  await dash.waitForTimeout(800); // the hit animation scales the life number for 0.6 s
  const r = await dash.evaluate((id) => {
    const rect = (el) => el.getBoundingClientRect();
    const text = (el) => { const g = document.createRange(); g.selectNodeContents(el); return rect(g); };
    const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    const out = { problems: [] };
    for (const tile of document.querySelectorAll('.tile')) {
      const tb = rect(tile);
      const inside = (el) => rect(el).left >= tb.left && rect(el).right <= tb.right && rect(el).bottom <= tb.bottom;
      const nm = tile.querySelector('.tile-name');
      if (rect(nm).width < 30) out.problems.push('name too narrow');
      for (const el of tile.querySelectorAll('.tile-head .badge, .tile-chg')) if (!inside(el)) out.problems.push('outside: ' + el.textContent.trim());
      const c = tile.querySelector('.tile-chg');
      if (c && hit(rect(c), text(tile.querySelector('.life')))) out.problems.push('badge on the life number');
      if (c && !/\u00b7 GM/.test(c.textContent)) out.problems.push('GM mark missing: ' + c.textContent);
      const g = c && c.querySelector('.chg-gm');
      if (g && (rect(g).right > rect(c).right || rect(g).bottom > rect(c).bottom)) out.problems.push('GM mark clipped: ' + c.textContent);
    }
    const tile = document.querySelector(`.tile[data-id="${id}"]`);
    out.mk = [...tile.querySelectorAll('.tile-mk')].map((m) => ({ label: m.getAttribute('aria-label'), shown: rect(m.querySelector('.mk-l')).width > 2 }));
    return out;
  }, sid);
  assert.deepEqual(r.problems, []);
  assert.equal(r.mk.length, 2, 'both markers on the starting player');
  assert.ok(r.mk.every((m) => m.label && !m.shown), 'icon-only in a narrow tile, the label stays accessible');
}));

test('changes: every seat of a shared phone has its own undo', { skip }, () => run(async () => {
  const gm = await console_();
  const p = await phone('shared');
  await join(p, 'Anna');
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.click('#seatBar a');
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  await start(gm);
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  const vis = (n) => p.isVisible(`.seat:nth-child(${n}) [data-act="undo"]`);
  assert.equal(await vis(1), false);
  const seatBox = () => layoutBoxes(p, ['.lbtn[data-d="-5"]', '.lbtn[data-d="1"]', '.s-life', '.s-cmd'].map((q) => '.seat:nth-child(2) ' + q));
  const sBefore = await seatBox();
  await p.click('.seat:nth-child(2) .lbtn[data-d="-5"]');
  await p.waitForSelector('.seat:nth-child(2) [data-act="undo"]:not(.off)');
  assert.deepEqual(await seatBox(), sBefore, 'the life buttons do not move when the undo button appears');
  assert.equal(await vis(1), false, 'the other seat has nothing to undo');
  await p.click('.seat:nth-child(2) [data-act="undo"]');
  await p.waitForSelector('.seat:nth-child(2) .g-life:text("40")');
  await p.waitForSelector('.seat:nth-child(2) [data-act="undo"]', { state: 'hidden' });
  assert.deepEqual(await seatBox(), sBefore, 'nor when it disappears');
}));

test('dice: a roll from the phone shows on the dashboard', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await start(gm);
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  await ben.waitForSelector('#gameScreen:not(.hidden)');
  await dash.waitForSelector('#draw:not(.hidden)'); // the start-player draw goes first
  await dash.waitForSelector('#draw.hidden', { state: 'attached', timeout: 15000 });
  const shown = (who) => dash.waitForFunction((w) => {
    const ov = document.querySelector('#rollOv');
    return !ov.classList.contains('hidden') && ov.querySelector('.roll-by').textContent.includes(w) ? ov.querySelector('.roll-result').textContent : false;
  }, who, { timeout: 5000 }).then((h) => h.jsonValue());

  // Anna rolls a d20 through the sheet, which closes afterwards.
  await anna.click('#diceBtn');
  await anna.waitForSelector('.dice-sheet:not(.hidden)');
  await anna.click('.dice-sheet [data-roll="d20"]');
  await anna.waitForSelector('.dice-sheet.hidden', { state: 'attached' });
  // Her phone spins the faces too and then shows the same result as the dashboard.
  await anna.waitForSelector('#diceResult .dice-spin');
  const n = Number(await shown('Anna'));
  assert.ok(n >= 1 && n <= 20, `d20 result ${n}`);
  await anna.waitForFunction((r) => {
    const el = document.querySelector('#diceResult');
    return !el.querySelector('.dice-spin') && el.textContent === `Anna rolled: ${r}`;
  }, n);
  // Escape closes the sheet without rolling.
  await anna.click('#diceBtn');
  await anna.waitForSelector('.dice-sheet:not(.hidden)');
  await anna.keyboard.press('Escape');
  await anna.waitForSelector('.dice-sheet.hidden', { state: 'attached' });

  // Ben rolls a coin right after: the overlay is replaced, Anna's phone shows his roll.
  await ben.click('#diceBtn');
  await ben.click('.dice-sheet [data-roll="coin"]');
  // Rolling again within 2 s is refused with a message: sent as soon as the server took the first roll
  // (his phone shows it), so the test does not depend on how long the dashboard animates.
  await ben.waitForFunction(() => /Ben/.test(document.querySelector('#diceResult').textContent));
  await ben.click('#diceBtn');
  await ben.click('.dice-sheet [data-roll="d6"]');
  await ben.waitForFunction(() => document.querySelector('#diceErr').textContent.trim() === 'Too fast – wait a moment');
  assert.match(await shown('Ben'), /^(Heads|Tails)$/);
  assert.equal(await dash.textContent('#rollOv .roll-by'), 'Ben flipped a coin');
  await anna.waitForFunction(() => /Ben/.test(document.querySelector('#diceResult').textContent));
  // Nothing stays on the dashboard.
  await dash.waitForSelector('#rollOv.hidden', { state: 'attached', timeout: 7000 });
  // The phone's result line goes away by itself.
  await anna.waitForFunction(() => document.querySelector('#diceResult').textContent.trim() === '', null, { timeout: 7000 });

  // The console rolls a coin as the game master.
  await gm.click('[data-roll="coin"]');
  await dash.waitForFunction(() => {
    const ov = document.querySelector('#rollOv');
    return !ov.classList.contains('hidden') && /GM/.test(ov.querySelector('.roll-by').textContent);
  }, null, { timeout: 5000 });
}));

test('dice: restoring a saved session does not replay its old roll', { skip }, () => run(async () => {
  const gm = await admin(srv);
  const [a] = await joinPlayers(srv, 2);
  await call(gm, 'admin:start');
  assert.deepEqual(await call(a.socket, 'player:roll', { kind: 'd20' }), { ok: true });
  await nextState(gm, (st) => st.roll && st.roll.by === a.id);
  await srv.stop();
  const fs = require('fs');
  const file = require('path').join(srv.dir, 'state.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.roll.at -= 60000; // the session was saved a minute after the roll
  fs.writeFileSync(file, JSON.stringify(saved));

  srv = await startServer({ dir: srv.dir }); // run() stops this one
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  await dash.waitForSelector('#lobby:not(.hidden)');
  await dash.evaluate(() => {
    const ov = document.querySelector('#rollOv');
    window.rollShown = false;
    new MutationObserver(() => { if (!ov.classList.contains('hidden')) window.rollShown = true; }).observe(ov, { attributes: true });
  });
  const gm2 = await admin(srv);
  assert.deepEqual(await call(gm2, 'admin:restore', { restore: true }), { ok: true });
  await dash.waitForSelector('#board:not(.hidden)');
  // A roll waiting for the start-player draw would come right after it.
  await dash.waitForSelector('#draw.hidden', { state: 'attached', timeout: 15000 });
  await dash.waitForTimeout(500);
  assert.equal(await dash.evaluate(() => window.rollShown), false, 'the old roll is not animated');
}));

test('dice: every seat of a shared phone can roll', { skip }, () => run(async () => {
  const gm = await console_();
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const p = await phone('shared');
  await join(p, 'Anna');
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.click('#seatBar a');
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  await start(gm);
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  await dash.waitForSelector('#draw:not(.hidden)'); // a roll during the draw would be stale afterwards
  await dash.waitForSelector('#draw.hidden', { state: 'attached', timeout: 15000 });
  await p.click('.seat:nth-child(2) [data-act="cmd"]');
  await p.click('.seat:nth-child(2) .seat-ov [data-roll="d6"]');
  await dash.waitForFunction(() => {
    const ov = document.querySelector('#rollOv');
    return !ov.classList.contains('hidden') && /Ben/.test(ov.querySelector('.roll-by').textContent) && /^[1-6]$/.test(ov.querySelector('.roll-result').textContent);
  }, null, { timeout: 8000 });
}));

test('dice: no replay after a reload, the sheet has a clear Cancel, names are escaped', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  const name = '<b>Bo</b>';
  const bo = await phone('Bo');
  await join(bo, name);
  await start(gm);
  await bo.waitForSelector('#gameScreen:not(.hidden)');
  await dash.waitForSelector('#draw:not(.hidden)');
  await dash.waitForSelector('#draw.hidden', { state: 'attached', timeout: 15000 });

  // Cancel: labelled and at least as tall as a roll button; closes the sheet without rolling.
  await bo.click('#diceBtn');
  await bo.waitForSelector('.dice-sheet:not(.hidden)');
  const cancel = await bo.locator('#diceCancel');
  assert.match(await cancel.textContent(), /Cancel/);
  const hc = (await cancel.boundingBox()).height;
  const hr = (await bo.locator('.dice-sheet [data-roll="d6"]').boundingBox()).height;
  assert.ok(hc >= hr - 1, `cancel ${hc}px vs roll ${hr}px`);
  await cancel.click();
  await bo.waitForSelector('.dice-sheet.hidden', { state: 'attached' });

  // A roll shows the name escaped.
  await bo.click('#diceBtn');
  await bo.click('.dice-sheet [data-roll="d6"]');
  await dash.waitForFunction(() => {
    const by = document.querySelector('#rollOv .roll-by');
    return !document.querySelector('#rollOv').classList.contains('hidden') && by.textContent.includes('<b>Bo</b>') && !by.querySelector('b');
  }, null, { timeout: 8000 });
  await dash.waitForSelector('#rollOv.hidden', { state: 'attached', timeout: 7000 });

  // A reload (like a reconnect) does not replay the old roll.
  await dash.reload();
  await dash.waitForSelector('.tile');
  await dash.waitForTimeout(800);
  assert.ok(await dash.$eval('#rollOv', (el) => el.classList.contains('hidden')), 'no overlay after reload');
}));

test('phone: leaving the lobby goes back to a fresh /play', { skip }, () => run(async () => {
  const p = await phone('phone');
  await join(p, 'Anna');
  await p.click('#leaveBtn');
  await p.click('.vl-dialog [data-answer="yes"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  assert.equal(new URL(p.url()).pathname, '/play');
  assert.equal(await p.evaluate(() => localStorage.getItem('vl-token')), null);
  // Install as app: without the browser's prompt, the steps are shown.
  await p.click('#joinScreen .pwa-install');
  await p.waitForSelector('.vl-dialog');
  assert.match(await p.textContent('.vl-dialog-text'), /Home Screen/);
  assert.equal(await p.$$eval('.vl-dialog button', (b) => b.length), 1);
}));

test('phone in portrait: the game master button on / is visible, nothing sticks out', { skip }, () => run(async () => {
  const p = await phone('main');
  await p.goto(srv.url + '/');
  await p.waitForSelector('#adminBtn');
  const box = await p.locator('#adminBtn').boundingBox();
  // The phone's screen width (innerWidth grows with content that sticks out).
  const { width } = p.viewportSize();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width, `button inside the screen (${JSON.stringify(box)}, ${width})`);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= width, 'no horizontal scrolling');
}));

test('dashboard on /: the console opens in a new tab, the dashboard stays', { skip }, () => run(async () => {
  const p = await page('main-desktop', { viewport: { width: 1300, height: 900 } });
  await p.goto(srv.url + '/');
  for (let i = 0; i < 2; i++) {
    const [tab] = await Promise.all([p.context().waitForEvent('page'), p.click('#adminBtn')]);
    await tab.waitForSelector('#pinInput, #adminActions', { state: 'visible' });
    assert.equal(new URL(tab.url()).pathname, '/admin');
    await tab.close();
  }
  assert.equal(new URL(p.url()).pathname, '/');
  assert.equal(await p.isVisible('#adminModal'), false, 'no console over the dashboard');
}));

test('desktop browser: no "install as app"', { skip }, () => run(async () => {
  const p = await page('desktop', { viewport: { width: 1300, height: 900 } });
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  assert.equal(await p.isVisible('#joinScreen .pwa-install'), false);
  assert.equal(await p.isVisible('#joinScreen .pwa-fs'), true);
}));

test('console: wrong PIN is refused, firewall hint opens on click only', { skip }, () => run(async () => {
  const p = await page('console', { viewport: { width: 1300, height: 900 } });
  await p.goto(srv.url + '/admin');
  await p.fill('#pinInput', '0000');
  await p.press('#pinInput', 'Enter');
  await p.waitForFunction(() => document.querySelector('#pinError').textContent.trim() !== '');
  assert.equal(await p.isVisible('#adminView'), false);
  await p.fill('#pinInput', PIN);
  await p.press('#pinInput', 'Enter');
  await p.waitForSelector('#adminView:not(.hidden)');
  assert.equal(await p.$eval('.ci-help', (d) => d.open), false);
  await p.click('.ci-help summary');
  assert.equal(await p.$eval('.ci-help', (d) => d.open), true);
  assert.match(await p.textContent('.ci-help'), new RegExp(`ufw allow ${srv.port}/tcp`));
  // The addresses are links that open in a new tab.
  await p.waitForSelector('#dashUrl a');
  assert.match(await p.getAttribute('#dashUrl a', 'href'), /\/dash$/);
  assert.equal(await p.getAttribute('#dashUrl a', 'target'), '_blank');
  assert.match(await p.getAttribute('#consoleJoinUrl a', 'href'), /\/play$/);
  // "View log" loads the action log when opened.
  await p.click('#logView summary');
  await p.waitForFunction(() => /admin:auth/.test(document.querySelector('#logText').textContent));
  const dash = await page('dashboard');
  await dash.goto(srv.url + '/dash');
  assert.equal(await dash.isVisible('.ci-help'), false, 'no hint on the dashboard');
  await dash.waitForSelector('#joinUrl a');
  assert.equal(await dash.textContent('#appVersion'), `v${require('../../package.json').version}`);
  assert.match(await dash.getAttribute('#joinUrl a', 'href'), /\/play$/);
}));

test('console: addresses fold during a game, short player cards on a phone', { skip }, () => run(async () => {
  const gm = await console_();
  const open = () => gm.$eval('#consoleHead', (d) => d.open);
  assert.equal(await open(), true, 'open in the lobby');
  const [anna] = await joinPlayers(srv, 2);
  await start(gm);
  await gm.waitForSelector('[data-act="2"]');
  await gm.waitForFunction(() => !document.querySelector('#consoleHead').open);
  assert.match(await gm.textContent('#headStatus'), /2 players.*dashboard/i);
  // Opened by hand it stays open when the state changes.
  await gm.click('#consoleHead > summary');
  await call(anna.socket, 'player:life', { delta: -1 });
  await gm.waitForFunction(() => document.querySelector('[data-setlife]').value === '39');
  assert.equal(await open(), true);
  // Wide: everything in the card. Narrow: colour, avatar and team only after Edit.
  assert.equal(await gm.isVisible('[data-team]'), true);
  assert.equal(await gm.isVisible('[data-edit]'), false);
  await gm.setViewportSize({ width: 360, height: 740 });
  assert.equal(await gm.isVisible('[data-team]'), false);
  await gm.click('[data-edit] >> nth=0');
  assert.equal(await gm.locator('[data-team]:visible').count(), 1, 'only this player');
  assert.equal(await gm.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing sticks out');
  // Back in the lobby the addresses open again.
  await gm.click('#consoleHead > summary');
  await gm.click('[data-act="2"]');
  await gm.click('.vl-dialog [data-answer="yes"]');
  await gm.waitForFunction(() => document.querySelector('#consoleHead').open);
}));

test('about page: components and licenses, reachable from phone and console', { skip }, () => run(async () => {
  const p = await phone('phone');
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  // Next to About: the game master console, in a new tab.
  const consoleLink = '#joinScreen .about-link[href="/admin"]';
  assert.equal(await p.getAttribute(consoleLink, 'target'), '_blank');
  assert.equal(await p.textContent(consoleLink), 'Console');
  await p.click('#joinScreen .about-link[href^="/about"]');
  await p.waitForSelector('.about-table');
  const text = await p.textContent('#groups');
  for (const name of ['express', 'socket.io', 'qrcode', '@fontsource/cinzel', 'tailwindcss', 'Electrobun', 'Bun']) {
    assert.ok(text.includes(name), name);
  }
  assert.match(await p.textContent('#appLine'), /GPL-3\.0/);
  await p.click('#backLink');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  const evil = await page('evil');
  await evil.goto(srv.url + '/about?from=//evil.example');
  assert.equal(await evil.getAttribute('#backLink', 'href'), '/play', 'no redirect to other sites');
  const gm = await console_();
  await gm.click('.adm-foot .about-link');
  await gm.waitForSelector('.about-table');
  await gm.click('#backLink');
  await gm.waitForSelector('#adminView:not(.hidden)');
}));

test('update: a page from another version reloads once with fresh files', { skip }, () => run(async () => {
  const p = await phone('phone');
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  const version = require('../../package.json').version;
  assert.equal(await p.evaluate(() => localStorage.getItem('vl-version')), version, 'first visit: no reload');
  let loads = 0;
  p.on('load', () => { loads += 1; });
  await p.evaluate(() => localStorage.setItem('vl-version', '0.0.1')); // files from an older version
  await p.reload();
  await p.waitForFunction(() => sessionStorage.getItem('vl-reloaded'));
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.waitForTimeout(500);
  assert.equal(loads, 2, 'one extra reload');
  assert.equal(await p.evaluate(() => localStorage.getItem('vl-version')), version);
}));

test('turn timer: the active player pauses it for the combat phase', { skip }, () => run(async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { turnTimer: 120 });
  const a = await phone('a');
  const b = await phone('b');
  await join(a, 'Anna');
  await join(b, 'Ben');
  await call(gm, 'admin:start');
  await call(gm, 'admin:table', { action: 'autofill' });
  await call(gm, 'admin:turn', { action: 'fixOrder' });
  let st = await nextState(gm, (st) => st.turn.status === 'confirm');
  // The seating is confirmed in turn order, starting player first.
  const first = st.players.find((x) => x.id === st.turn.order[0]).name === 'Anna' ? a : b;
  const other = first === a ? b : a;
  for (const p of [first, other]) await p.click('#confirmYes');
  st = await nextState(gm, (st) => st.turn.status === 'running');
  await first.click('#combatBtn');
  await first.waitForSelector('#combatBtn.on');
  await first.waitForFunction(() => document.querySelector('.t-timer').textContent.startsWith('⏸'));
  await other.waitForSelector('.t-combat');
  assert.equal(await other.$('#combatBtn'), null, 'only the active player has the button');
  await first.click('#combatBtn');
  await first.waitForSelector('#combatBtn:not(.on)');
  await other.waitForSelector('.t-combat', { state: 'detached' });
}));

test('counters: poison, commander tax and an own counter on the phone', { skip }, () => run(async () => {
  const gm = await console_();
  const a = await phone('Anna'); await join(a, 'Anna');
  const b = await phone('Ben'); await join(b, 'Ben');
  await start(gm);
  await a.waitForSelector('#gameScreen:not(.hidden)');
  for (let i = 0; i < 3; i++) await a.click('#gCtr .cbtn[data-k="poison"][data-d="1"]');
  await a.waitForSelector('#gCtr .ctr-row:first-child .cmd-val:text("3")');
  await a.click('#gCtr .cbtn[data-k="tax"][data-d="2"]');
  await a.waitForSelector('#gCtr .ctr-row:nth-child(2) .cmd-val:text("2")');
  const xss = '<img src=x onerror=__xss=1>';
  await a.fill('#ctrName', xss.slice(0, 16));
  await a.click('#ctrAdd');
  await a.waitForSelector('#gCtr .ctr-row:nth-child(3)');
  assert.equal(await a.evaluate(() => window.__xss), undefined);
  assert.equal(await a.inputValue('#ctrName'), '', 'the field is emptied');
  await a.click('#gCtr .ctr-row:nth-child(3) .cbtn[data-d="1"]');
  await a.waitForSelector('#gCtr .ctr-row:nth-child(3) .cmd-val:text("1")');
  await a.click('#gCtr .ctr-del');
  await a.click('.vl-dialog-box [data-answer="yes"]');
  await a.waitForFunction(() => document.querySelectorAll('#gCtr .ctr-row').length === 2);

  // dashboard: poison and commander tax on Anna's tile; an own counter as a chip once it is above 0
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  await dash.waitForSelector('.tile:has(.tile-name:text("Anna")) .cmd.poison:has-text("3")');
  await dash.waitForSelector('.tile:has(.tile-name:text("Anna")) .tile-tax:has-text("2")');
  await a.fill('#ctrName', 'Energy');
  await a.click('#ctrAdd');
  await a.click('#gCtr .ctr-row:nth-child(3) .cbtn[data-d="1"]');
  await dash.waitForSelector('.tile:has(.tile-name:text("Anna")) .cmd.ctr:has-text("Energy")');

  // console: the game master corrects Anna's poison
  const anna = await gm.$eval('[data-name]', (el) => el.dataset.name);
  await gm.click(`[data-toggle="${anna}"]`);
  await gm.click(`[data-ctr="poison|${anna}||1"]`);
  await a.waitForSelector('#gCtr .ctr-row:first-child .cmd-val:text("4")');
}));

test('join form: a free colour is preselected and Join is reachable without scrolling', { skip }, () => run(async () => {
  const a = await phone('Anna');
  await join(a, 'Anna');
  const p = await phone('Ben');
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  // one colour is chosen, it is not Anna's, and its name is shown
  assert.equal(await p.$$eval('.swatch.sel', (s) => s.length), 1);
  assert.equal(await p.$$eval('.swatch.sel.taken', (s) => s.length), 0);
  assert.notEqual((await p.textContent('#colorName')).trim(), '');
  // the Join button sits inside the first screen
  const box = await p.locator('#joinBtn').boundingBox();
  assert.ok(box.y + box.height <= p.viewportSize().height, `Join at ${box.y}`);
  // joining needs no colour tap
  await p.fill('#nameInput', 'Ben');
  await p.click('#joinBtn');
  await p.waitForSelector('#waitScreen:not(.hidden)');
  assert.equal(await p.evaluate(() => window.scrollY), 0);
}));

test('join form: a random default name, 🎲 picks another', { skip }, () => run(async () => {
  const p = await phone('names');
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  const first = await p.inputValue('#nameInput');
  assert.ok(first.length > 3, `default name: "${first}"`);
  let other = first;
  for (let i = 0; i < 5 && other === first; i++) {
    await p.click('#rerollName');
    other = await p.inputValue('#nameInput');
  }
  assert.notEqual(other, first);
  assert.match(await p.textContent('#nameCount'), new RegExp(`^${Array.from(other).length}/`));
  // Tapping the field empties it for typing; left empty, the suggestion comes back.
  await p.focus('#nameInput');
  assert.equal(await p.inputValue('#nameInput'), '');
  await p.click('#joinTitle');
  assert.equal(await p.inputValue('#nameInput'), other);
  await p.fill('#nameInput', 'Mo');
  await p.click('#joinTitle');
  await p.focus('#nameInput');
  assert.equal(await p.inputValue('#nameInput'), 'Mo', 'an own name stays');
}));

test('join form: the avatars stay in place, the suggested one first, and without an own name the name follows', { skip }, () => run(async () => {
  const p = await phone('avatars');
  await p.goto(srv.url + '/play');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  const name = () => p.inputValue('#nameInput');
  const grid = () => p.$$eval('#avatarGrid .av-pick', (els) => els.map((e) => e.dataset.avatar));
  // The grid: 16 different avatars, exactly one selected, none shown elsewhere on the form.
  const check = async (what, selected) => {
    const ids = await grid();
    assert.equal(ids.length, 16, what);
    assert.equal(new Set(ids).size, 16, `${what}: no avatar twice`);
    assert.deepEqual(await p.$$eval('#joinScreen .sel[data-avatar]', (els) => els.map((e) => e.dataset.avatar)), [selected || ids[0]], `${what}: selected`);
    assert.equal(await p.$$eval('#joinScreen [data-avatar]', (els) => els.filter((e) => e.offsetParent).length), 16, `${what}: shown only in the grid`);
    return ids;
  };
  const pick = async (n) => {
    const ids = await grid();
    await p.click(`#avatarGrid .av-pick >> nth=${n}`);
    assert.deepEqual(await check(`after picking ${ids[n]}`, ids[n]), ids, 'nothing moves');
    return ids[n];
  };

  const before = await check('at the start');
  assert.ok(await p.evaluate(() => document.querySelector('#avatarGrid').getBoundingClientRect().bottom <= document.querySelector('#palette').getBoundingClientRect().top), 'avatars above the colours');
  assert.equal(await name(), AVATARS.name(before[0], 'en'));

  // Suggested name: it follows the avatar, also back to the first one.
  let id = await pick(5);
  assert.equal(await name(), AVATARS.name(id, 'en'));
  assert.match(await p.textContent('#nameCount'), new RegExp(`^${Array.from(await name()).length}/`));
  assert.equal(await pick(0), before[0]);
  assert.equal(await name(), AVATARS.name(before[0], 'en'));

  // Emptied field.
  await p.focus('#nameInput');
  assert.equal(await name(), '');
  id = await pick(3);
  assert.equal(await name(), AVATARS.name(id, 'en'));

  // An own name stays; once it is deleted, the name of the avatar takes its place.
  await p.fill('#nameInput', 'Mo');
  id = await pick(7);
  assert.equal(await name(), 'Mo');
  await p.fill('#nameInput', '');
  await p.click('#joinTitle');
  assert.equal(await name(), AVATARS.name(id, 'en'));

  // 🎲 deals new ones, again with the suggested one first. A typed avatar name selects that avatar;
  // if it is not offered, it takes the last place.
  const typed = async (text, avatar) => {
    const ids = await grid();
    await p.fill('#nameInput', text);
    assert.deepEqual(await check(`typed ${text}`, avatar), ids.includes(avatar) ? ids : [...ids.slice(0, 15), avatar]);
  };
  do {
    await p.click('#rerollName');
    assert.equal(await name(), AVATARS.name((await check('after 🎲'))[0], 'en'));
  } while ((await grid()).includes('parrot-umbrella'));
  await typed(AVATARS.name((await grid())[8], 'en'), (await grid())[8]);
  await typed('umbrella parrot', 'parrot-umbrella');
  await p.fill('#nameInput', '');
  await p.click('#joinTitle');
  assert.equal(await name(), 'Umbrella Parrot', 'deleted again: the name of the selected avatar');

  // Somebody else takes the selected avatar: only this one is replaced, the new one is selected.
  await p.click('#joinTitle');
  const offered = await grid();
  const other = await srv.connect();
  assert.ok((await call(other, 'player:join', { name: 'Other', color: COLORS[0], avatar: 'parrot-umbrella' })).id);
  await p.waitForSelector('#avatarGrid [data-avatar="parrot-umbrella"]', { state: 'detached' });
  id = (await grid())[15];
  assert.deepEqual((await check('avatar taken', id)).slice(0, 15), offered.slice(0, 15));
  assert.equal(await name(), AVATARS.name(id, 'en'));

  // Editing: the suggested name still follows, an own one does not.
  const edit = async () => { await p.click('#editBtn'); await p.waitForSelector('#joinScreen:not(.hidden)'); };
  const save = async () => { await p.click('#joinBtn'); await p.waitForSelector('#waitScreen:not(.hidden)'); };
  await p.click('.swatch:not(.taken) >> nth=0');
  await save();
  await edit();
  assert.equal((await check('edit'))[0], id);
  id = await pick(4);
  assert.equal(await name(), AVATARS.name(id, 'en'));
  await p.fill('#nameInput', 'Mo');
  await save();
  await edit();
  await p.fill('#nameInput', '');
  await p.click('#joinTitle');
  assert.equal(await name(), AVATARS.name(id, 'en'), 'own name deleted while editing');
  await p.fill('#nameInput', 'Mo');
  await pick(2);
  assert.equal(await name(), 'Mo');
}));

test('direct attack: send, block, undo', { skip }, () => run(async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { directAttack: true });
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await call(gm, 'admin:start');
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  await ben.waitForSelector('#gameScreen:not(.hidden)');
  const st = await nextState(gm, (s) => s.players.length === 2);
  const benId = st.players.find((p) => p.name === 'Ben').id;
  const annaId = st.players.find((p) => p.name === 'Anna').id;

  // Anna opens the sheet: Cancel is as big as Attack.
  await anna.click('#atkBtn');
  await anna.waitForSelector('#atkSheet:not(.hidden)');
  const send = anna.locator('#atkSheet [data-atk-act="send"]');
  const cancel = anna.locator('#atkSheet [data-atk-act="cancel"]');
  assert.equal((await send.textContent()).trim(), 'Attack');
  assert.equal((await cancel.textContent()).trim(), 'Cancel');
  const bs = await send.boundingBox();
  const bc = await cancel.boundingBox();
  assert.ok(Math.abs(bs.height - bc.height) < 1 && Math.abs(bs.width - bc.width) < 1, `cancel ${bc.width}x${bc.height} vs attack ${bs.width}x${bs.height}`);
  // Escape closes it without attacking.
  await anna.keyboard.press('Escape');
  await anna.waitForSelector('#atkSheet.hidden', { state: 'attached' });

  // Ben, damage 7, of which commander damage 3.
  await anna.click('#atkBtn');
  await anna.click(`#atkSheet [data-atk-to="${benId}"]`);
  for (let i = 0; i < 6; i++) await anna.click('#atkSheet [data-atk="dmg"][data-d="1"]');
  for (let i = 0; i < 3; i++) await anna.click('#atkSheet [data-atk="cmd"][data-d="1"]');
  assert.equal(await anna.textContent('#atkSheet [data-atk-val="dmg"]'), '7');
  assert.equal(await anna.textContent('#atkSheet [data-atk-val="cmd"]'), '3');
  assert.equal(await anna.$('#atkSheet [data-atk-slot]'), null, 'no commander choice with one commander');
  await send.click();
  await anna.waitForSelector('#atkSheet.hidden', { state: 'attached' });
  await anna.waitForFunction(() => /Ben: 7 \(3 commander\).*waiting/.test(document.querySelector('#atkOut').textContent));
  assert.ok(await anna.isVisible('#atkOut [data-atk-act="withdraw"]'));

  // Ben answers: two steppers starting at 0, a live confirm button with focus.
  await ben.waitForSelector('#blkBox:not(.hidden)');
  assert.equal((await ben.textContent('#blkBox .blk-text')).trim(), 'Anna attacks you: 7 damage, 3 of it commander damage.');
  const confirm = '#blkBox [data-blk-act="confirm"]';
  assert.equal((await ben.textContent(confirm)).trim(), 'Confirm: −7 life +3 commander damage');
  assert.ok(await ben.$eval(confirm, (b) => document.activeElement === b), 'confirm has the focus');
  assert.equal(await ben.textContent('#blkBox [data-blk-val="block"]'), '0');
  assert.equal(await ben.textContent('#blkBox [data-blk-val="blockCmd"]'), '0');
  // Block everything fills both steppers, nothing is sent before Confirm.
  await ben.click('#blkBox [data-blk-act="all"]');
  assert.equal((await ben.textContent(confirm)).trim(), 'Confirm: no damage');
  assert.ok(await ben.isDisabled('#blkBox [data-blk-act="all"]'));
  for (let i = 0; i < 3; i++) await ben.click('#blkBox [data-blk="block"][data-d="-1"]');
  for (let i = 0; i < 2; i++) await ben.click('#blkBox [data-blk="blockCmd"][data-d="-1"]');
  assert.equal((await ben.textContent(confirm)).trim(), 'Confirm: −5 life +2 commander damage');
  await ben.click(confirm);
  await ben.waitForSelector('#blkBox.hidden', { state: 'attached' });
  await ben.waitForSelector('#gLife:text("35")');
  let s = await nextState(gm, (x) => x.players.find((p) => p.id === benId).life === 35);
  assert.equal(VL.cmdValue(s.players.find((p) => p.id === benId), annaId), 2);
  await anna.waitForFunction(() => document.querySelector('#atkOut').textContent.trim() === '');

  // Ben's Undo reverts the whole attack.
  await ben.click('#undoBtn');
  await ben.waitForSelector('#gLife:text("40")');
  s = await nextState(gm, (x) => x.players.find((p) => p.id === benId).life === 40);
  assert.equal(VL.cmdValue(s.players.find((p) => p.id === benId), annaId), 0);

  // Anna attacks again and withdraws: Ben's dialog goes away.
  await anna.click('#atkBtn');
  await anna.click(`#atkSheet [data-atk-to="${benId}"]`);
  await anna.click('#atkSheet [data-atk-act="send"]');
  await ben.waitForSelector('#blkBox:not(.hidden)');
  assert.equal((await ben.textContent('#blkBox .blk-text')).trim(), 'Anna attacks you: 1 damage.');
  assert.equal(await ben.isVisible('#blkBox [data-blk="blockCmd"]'), false, 'no commander stepper without commander damage');
  await ben.click('#blkBox [data-blk="block"][data-d="1"]');
  assert.equal((await ben.textContent(confirm)).trim(), 'Confirm: no damage');
  await anna.click('#atkOut [data-atk-act="withdraw"]');
  await ben.waitForSelector('#blkBox.hidden', { state: 'attached' });
  assert.equal(await ben.textContent('#gLife'), '40');

  // Ben asks to cancel; Anna declines, then accepts when he asks again.
  await anna.click('#atkBtn');
  await anna.click(`#atkSheet [data-atk-to="${benId}"]`);
  await anna.click('#atkSheet [data-atk-act="send"]');
  await ben.waitForSelector('#blkBox:not(.hidden)');
  const askCancel = '#blkBox [data-blk-act="cancel"]';
  assert.equal((await ben.textContent(askCancel)).trim(), 'Ask to cancel');
  await ben.click(askCancel);
  await ben.waitForFunction(() => /Waiting for Anna to agree/.test(document.querySelector('#blkBox').textContent));
  assert.ok(await ben.$eval(askCancel, (b) => b.disabled), 'asked once');
  await anna.waitForFunction(() => /Asks to cancel/.test(document.querySelector('#atkOut').textContent));
  assert.equal((await anna.textContent('#atkOut [data-atk-act="withdraw"]')).trim(), 'Cancel attack');
  await anna.click('#atkOut [data-atk-act="keep"]');
  await ben.waitForFunction(() => !/Waiting for Anna/.test(document.querySelector('#blkBox').textContent));
  await ben.waitForSelector(`${askCancel}:not([disabled])`);
  await ben.click(askCancel);
  await anna.waitForSelector('#atkOut [data-atk-act="keep"]');
  await anna.click('#atkOut [data-atk-act="withdraw"]');
  await ben.waitForSelector('#blkBox.hidden', { state: 'attached' });
  assert.equal(await ben.textContent('#gLife'), '40');

  // Back to the lobby with the dialog open: it goes with the game screen (no Tab trap left behind).
  await anna.click('#atkBtn');
  await anna.click(`#atkSheet [data-atk-to="${benId}"]`);
  await anna.click('#atkSheet [data-atk-act="send"]');
  await ben.waitForSelector('#blkBox:not(.hidden)');
  await call(gm, 'admin:toLobby');
  await ben.waitForSelector('#waitScreen:not(.hidden)');
  assert.ok(await ben.$eval('#blkBox', (el) => el.classList.contains('hidden')), 'dialog closed in the lobby');
  await call(gm, 'admin:start');
  await anna.waitForSelector('#atkBtn:not(.hidden)');

  // Mode off: no attack button.
  await call(gm, 'admin:settings', { directAttack: false });
  await anna.waitForSelector('#atkBtn', { state: 'hidden' });
}));

test('direct attack: undo inside the block dialog, quiet repeat withdraw', { skip }, () => run(async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { directAttack: true });
  const anna = await phone('Anna');
  const ben = await phone('Ben');
  const cara = await phone('Cara');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await join(cara, 'Cara');
  await call(gm, 'admin:start');
  for (const q of [anna, ben, cara]) await q.waitForSelector('#gameScreen:not(.hidden)');
  const st = await nextState(gm, (s) => s.players.length === 3);
  const benId = st.players.find((p) => p.name === 'Ben').id;
  const attack = async (q, dmg) => {
    await q.click('#atkBtn');
    await q.click(`#atkSheet [data-atk-to="${benId}"]`);
    for (let i = 1; i < dmg; i++) await q.click('#atkSheet [data-atk="dmg"][data-d="1"]');
    await q.click('#atkSheet [data-atk-act="send"]');
    await q.waitForSelector('#atkSheet.hidden', { state: 'attached' });
  };
  await attack(anna, 3);
  await ben.waitForSelector('#blkBox:not(.hidden)');
  assert.equal(await ben.isVisible('#blkBox [data-blk-act="undo"]'), false, 'nothing to undo yet');
  await attack(cara, 2);
  await ben.click('#blkBox [data-blk-act="confirm"]');
  await ben.waitForSelector('#gLife:text("37")');
  // The second attack's dialog is open and covers the Undo button: it has its own.
  await ben.waitForFunction(() => /Cara/.test(document.querySelector('#blkBox .blk-text').textContent));
  const undo = ben.locator('#blkBox [data-blk-act="undo"]');
  await undo.waitFor();
  assert.equal((await undo.textContent()).trim(), '↶ Undo');
  const ub = await undo.boundingBox();
  assert.ok(ub.height >= 44, `undo is ${ub.height}px high`);
  const cb = await ben.locator('#blkBox [data-blk-act="confirm"]').boundingBox();
  assert.ok(ub.width >= cb.width - 1, 'undo is as wide as confirm');
  await undo.click();
  await ben.waitForSelector('#gLife:text("40")');
  assert.equal(await ben.isVisible('#blkBox'), true, 'the second dialog stays open');
  assert.equal(await ben.isVisible('#blkBox [data-blk-act="undo"]'), false, 'one undo per change');
  assert.match(await ben.textContent('#blkBox .blk-text'), /Cara/);
  await ben.click('#blkBox [data-blk-act="confirm"]');
  await ben.waitForSelector('#gLife:text("38")');

  // A second tap on Withdraw while the attack is already gone shows no error.
  await attack(anna, 1);
  await ben.waitForSelector('#blkBox:not(.hidden)');
  await anna.evaluate(() => {
    const b = document.querySelector('#atkOut [data-atk-act="withdraw"]');
    b.click();
    b.disabled = false; // a re-render re-enables it before the ack
    b.click();
  });
  await ben.waitForSelector('#blkBox.hidden', { state: 'attached' });
  await anna.waitForTimeout(300);
  assert.equal((await anna.textContent('#undoErr')).trim(), '', 'no error for the repeat tap');
}));

test('direct attack: on a shared phone sheet and dialog stay inside their seats', { skip }, () => run(async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { directAttack: true });
  const p = await phone('shared');
  await join(p, 'Anna');
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.click('#seatBar a');
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  await call(gm, 'admin:start');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  const st = await nextState(gm, (s) => s.phase === 'running');
  const anna = st.players.find((x) => x.name === 'Anna');
  const A = '.seat:nth-child(1)';
  const B = '.seat:nth-child(2)';

  // Anna opens her sheet: Ben is the only opponent; Cancel is as big as Attack.
  await p.click(`${A} [data-act="atk-open"]`);
  await p.waitForSelector(`${A} .seat-ov [data-atk-act="send"]`);
  assert.equal(await p.isVisible(`${B} .seat-ov`), false, 'nothing over the other seat');
  const bs = await p.locator(`${A} [data-atk-act="send"]`).boundingBox();
  const bc = await p.locator(`${A} [data-atk-act="cancel"]`).boundingBox();
  assert.ok(Math.abs(bs.height - bc.height) < 1 && Math.abs(bs.width - bc.width) < 1, `cancel ${bc.width}x${bc.height} vs attack ${bs.width}x${bs.height}`);
  for (let i = 0; i < 3; i++) await p.click(`${A} [data-atk="dmg"][data-d="1"]`);
  // An update from elsewhere keeps the half-filled sheet and the focus.
  await call(gm, 'admin:life', { id: anna.id, delta: -1 });
  await p.waitForSelector(`${A} .g-life:text("39")`);
  assert.equal(await p.textContent(`${A} [data-atk-val="dmg"]`), '4');
  assert.ok(await p.$eval(`${A} [data-atk="dmg"][data-d="1"]`, (b) => document.activeElement === b), 'focus kept');
  await p.click(`${A} [data-atk-act="send"]`);
  await p.waitForSelector(`${A} .seat-ov`, { state: 'hidden' });
  await p.waitForFunction((q) => /Ben: 4.*waiting/.test(document.querySelector(q).textContent), `${A} .s-atk-out`);

  // Ben's dialog only inside Ben's seat; Anna's seat stays usable.
  await p.waitForSelector(`${B} .seat-ov [data-blk-act="confirm"]`);
  assert.equal(await p.$$eval('[data-blk-act]', (els) => els.filter((e) => !e.closest('.seat:nth-child(2)')).length), 0);
  assert.equal(await p.isVisible('#blkBox'), false, 'not the phone dialog over the table');
  assert.equal(await p.isVisible(`${A} .seat-ov`), false);
  assert.equal(await p.isVisible(`${B} [data-blk="blockCmd"]`), false, 'no commander stepper without commander damage');
  await p.click(`${B} [data-blk="block"][data-d="1"]`);
  await p.click(`${A} .lbtn[data-d="-1"]`);
  await p.waitForSelector(`${A} .g-life:text("38")`);
  assert.equal(await p.textContent(`${B} [data-blk-val="block"]`), '1', 'the stepper survives the update');
  assert.equal((await p.textContent(`${B} [data-blk-act="confirm"]`)).trim(), 'Confirm: −3 life');
  await p.click(`${B} [data-blk-act="confirm"]`);
  await p.waitForSelector(`${B} .g-life:text("37")`);
  await p.waitForSelector(`${B} .seat-ov`, { state: 'hidden' });
  await p.waitForFunction((q) => document.querySelector(q).textContent.trim() === '', `${A} .s-atk-out`);
  for (const fit of await p.$$eval('.seat-body', (els) => els.map((e) => e.scrollHeight <= e.clientHeight + 1))) assert.ok(fit);

  // Mode off: no attack button.
  await call(gm, 'admin:settings', { directAttack: false });
  await p.waitForSelector(`${A} [data-act="atk-open"]`, { state: 'hidden' });
}));

test('direct attack: dashboard badge and console', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1600, height: 900 } });
  await dash.goto(srv.url + '/dash');
  const gm = await console_();
  // The checkbox turns the mode on and off.
  await gm.check('#setDirectAttack');
  const on = await admin(srv);
  await nextState(on, (s) => s.settings.directAttack === true);
  await gm.uncheck('#setDirectAttack');
  await nextState(on, (s) => s.settings.directAttack === false);
  await gm.check('#setDirectAttack');
  await nextState(on, (s) => s.settings.directAttack === true);

  const anna = await phone('Anna');
  const ben = await phone('Ben');
  await join(anna, 'Anna');
  await join(ben, 'Ben');
  await start(gm);
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  assert.equal(await gm.isVisible('.adm-atk-row'), false, 'no open attacks, no list');
  await anna.click('#atkBtn');
  await anna.click('#atkSheet [data-atk-act="send"]'); // Ben is the only opponent, 1 damage
  const tileBadge = (name) => dash.evaluate((n) => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === n);
    const b = tile && tile.querySelector('.tile-chg');
    return b ? b.textContent.replace(/\s+/g, ' ').trim() : null;
  }, name);
  await anna.click('#atkOut [data-atk-act="withdraw"]');
  await gm.waitForSelector('.adm-atk-row', { state: 'detached' });
  await anna.click('#atkBtn');
  for (let i = 0; i < 6; i++) await anna.click('#atkSheet [data-atk="dmg"][data-d="1"]');
  for (let i = 0; i < 3; i++) await anna.click('#atkSheet [data-atk="cmd"][data-d="1"]');
  await anna.click('#atkSheet [data-atk-act="send"]');
  await gm.waitForSelector('.adm-atk-row');
  assert.match(await gm.textContent('#admAttacksTitle'), /^Open attacks \(1\)$/);
  assert.match((await gm.textContent('.adm-atk-row')).replace(/\s+/g, ' '), /Anna.*⚔ →.*Ben.*7 Damage, 3 of it commander damage.*Ben: 40 → 33 life.*Commander damage from Anna: 0 → 3/);
  // Ben asks to cancel: the console says so, even while the game master types into a field.
  await gm.focus('#adminPlayers [data-name]');
  await ben.click('#blkBox [data-blk-act="cancel"]');
  await gm.waitForSelector('.adm-atk-ask:text("Ben asks to cancel")');
  await gm.evaluate(() => document.activeElement.blur());
  await dash.waitForFunction(() => [...document.querySelectorAll('.tile-chg')].some((b) => b.querySelector('.atk-v')?.textContent === '7' && b.querySelector('.atk-av svg') && /Anna/.test(b.title)));
  assert.equal(await tileBadge('Anna'), null, 'the attacker has no badge');
  const geo = await dash.evaluate(() => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.tile-name').textContent === 'Ben');
    const r = (el) => { const g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect(); };
    const c = tile.querySelector('.tile-chg').getBoundingClientRect();
    const l = r(tile.querySelector('.life'));
    const tb = tile.getBoundingClientRect();
    return { hit: !(c.right <= l.left || l.right <= c.left || c.bottom <= l.top || l.bottom <= c.top), inside: c.right <= tb.right && c.left >= tb.left, name: tile.querySelector('.tile-name').getBoundingClientRect().width };
  });
  assert.equal(geo.hit, false, 'attack badge does not cover the life number');
  assert.ok(geo.inside && geo.name > 30);
  // Confirm and Withdraw are the same size.
  const bc = await gm.locator('.adm-atk-row [data-atk-gm="confirm"]').boundingBox();
  const bw = await gm.locator('.adm-atk-row [data-atk-gm="withdraw"]').boundingBox();
  assert.ok(Math.abs(bc.width - bw.width) < 1 && Math.abs(bc.height - bw.height) < 1, 'same size');
  assert.ok(bc.height < 50, 'the labels stay on one line');
  // On a narrow screen, in German: no label sticks out of its button.
  await gm.setViewportSize({ width: 360, height: 740 });
  await call(on, 'admin:settings', { language: 'de' });
  await gm.waitForSelector('.adm-atk-btns .btn:text("Schaden anwenden")');
  const fits = await gm.$$eval('.adm-atk-btns .btn', (bs) => bs.map((b) => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().right <= innerWidth));
  assert.deepEqual(fits, [true, true]);
  await call(on, 'admin:settings', { language: 'en' });
  await gm.setViewportSize({ width: 1300, height: 900 });
  // The GM confirms without a block: 7 life (commander damage takes life too), shown as the usual change badge.
  await gm.click('.adm-atk-row [data-atk-gm="confirm"]');
  await gm.waitForSelector('.adm-atk-row', { state: 'detached' });
  await dash.waitForFunction(() => [...document.querySelectorAll('.tile-chg')].some((b) => !b.classList.contains('tile-atk')));
  assert.equal(await ben.textContent('#gLife'), '33');
  // Another attack: withdrawn from the console, the badge goes away.
  await anna.click('#atkBtn');
  await anna.click('#atkSheet [data-atk-act="send"]');
  await gm.click('.adm-atk-row [data-atk-gm="withdraw"]');
  await gm.waitForSelector('.adm-atk-row', { state: 'detached' });
  await dash.waitForFunction(() => ![...document.querySelectorAll('.tile-atk')].length);
  assert.equal(await ben.textContent('#gLife'), '33');
}));

test('direct attack: the badge fits in 8 narrow tiles', { skip }, () => run(async () => {
  const dash = await page('dashboard', { viewport: { width: 1280, height: 720 } });
  const players = await joinPlayers(srv, 8);
  const gm = await admin(srv);
  await call(gm, 'admin:settings', { directAttack: true });
  await call(gm, 'admin:start', {});
  await dash.goto(srv.url + '/dash');
  await dash.waitForSelector('.tile');
  await call(players[0].socket, 'player:attack', { to: players[1].id, dmg: 12, cmd: 5, slot: 1 });
  await call(players[2].socket, 'player:attack', { to: players[1].id, dmg: 3, cmd: 0, slot: 1 });
  await dash.waitForSelector('.tile-atk');
  const r = await dash.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect();
    const tile = document.querySelector('.tile:has(.tile-atk)');
    const g = document.createRange(); g.selectNodeContents(tile.querySelector('.life'));
    const l = rect(g); const c = rect(tile.querySelector('.tile-atk')); const tb = rect(tile);
    const kids = [...tile.querySelectorAll('.tile-atk .atk-top, .tile-atk .atk-sub')].map((k) => k.scrollWidth <= k.clientWidth + 1 && rect(k).right <= c.right);
    return { hit: !(c.right <= l.left || l.right <= c.left || c.bottom <= l.top || l.bottom <= c.top), inside: c.right <= tb.right && c.left >= tb.left, name: rect(tile.querySelector('.tile-name')).width, kids, text: tile.querySelector('.tile-atk').innerText.replace(/\s+/g, ' ').trim() };
  });
  if (process.env.SHOTS) await dash.screenshot({ path: `${process.env.SHOTS}/badge-8.png` });
  assert.equal(r.hit, false);
  assert.ok(r.inside && r.name > 30);
  assert.ok(r.kids.every(Boolean), 'sword, count and amount are not cut: ' + r.text);
  assert.match(r.text, /^\u2694 12 \u{1F396} 5 \+1$/u);
}));

test('each opponent loses life and conceding: phone and dashboard', { skip }, () => run(async () => {
  const gm = await admin(srv);
  const [ben, cara] = await joinPlayers(srv, 2);
  const anna = await phone('Anna');
  await join(anna, 'Anna');
  await call(gm, 'admin:start');
  await anna.waitForSelector('#gameScreen:not(.hidden)');
  const life = (id, n) => nextState(gm, (s) => s.players.find((p) => p.id === id).life === n);
  const dash = await page('dash-drain');
  await dash.goto(srv.url + '/dash');
  await dash.waitForSelector('.tile');

  // 2 from each of the two opponents, the sum for Anna.
  await anna.click('#drnBtn');
  await anna.waitForSelector('#drnSheet:not(.hidden)');
  await anna.click('#drnSheet [data-drn="n"][data-d="1"]');
  await anna.click('#drnSheet [data-drn-gain="sum"]');
  const send = anna.locator('#drnSheet [data-drn-act="send"]');
  assert.equal((await send.textContent()).trim(), 'Apply: −2 each, you +4');
  if (process.env.SHOTS) await anna.screenshot({ path: `${process.env.SHOTS}/drain-phone.png` });
  await send.click();
  await anna.waitForSelector('#drnSheet', { state: 'hidden' });
  await life(ben.id, 38);
  await life(cara.id, 38);
  await anna.waitForFunction(() => document.querySelector('#gLife').textContent === '44');
  await dash.waitForSelector(`.tile[data-id="${ben.id}"] .tile-chg`);
  assert.equal(await dash.textContent(`.tile[data-id="${ben.id}"] .tile-chg`), '−2 Anna');
  await anna.click('#undoBtn:not(.off)');
  await life(ben.id, 40);
  await anna.waitForFunction(() => document.querySelector('#gLife').textContent === '40');

  // Conceding asks first; the way back stays on the same button.
  if (process.env.SHOTS) await anna.screenshot({ path: `${process.env.SHOTS}/game-phone.png` });
  await anna.click('#concedeBtn');
  await anna.click('.vl-dialog [data-answer="yes"]');
  await anna.waitForSelector('#gDead:not(.hidden)');
  assert.equal(await anna.textContent('#gDead'), 'Conceded');
  assert.equal(await anna.isVisible('#drnBtn'), false);
  await dash.waitForSelector('.tile.dead .dead-label');
  assert.equal(await dash.textContent('.tile.dead .dead-label'), 'Conceded');
  if (process.env.SHOTS) await dash.screenshot({ path: `${process.env.SHOTS}/concede-dash.png` });
  assert.equal(await anna.textContent('#concedeBtn'), '↩ Back in the game');
  await anna.click('#concedeBtn');
  await anna.waitForSelector('#gDead', { state: 'hidden' });
}));

test('recap: the dashboard shows the course of the game under the winner', { skip }, () => run(async () => {
  const gm = await admin(srv);
  await call(gm, 'admin:resetAll');
  await call(gm, 'admin:toLobby');
  await call(gm, 'admin:settings', { directAttack: true });
  const [a, b, c, d] = await joinPlayers(srv, 4);
  await call(gm, 'admin:start');
  const dash = await page('dash-recap');
  await dash.goto(srv.url + '/dash');
  await dash.waitForSelector('.tile');
  const attack = async (from, to, dmg, cmd) => {
    await call(from.socket, 'player:attack', { to: to.id, dmg, cmd, slot: 1 });
    const st = await nextState(gm, (s) => s.attacks.length === 1);
    await call(to.socket, 'player:block', { id: st.attacks[0].id, block: 0, blockCmd: 0 });
  };
  await attack(a, b, 12, 0);
  await dash.waitForTimeout(3200); // a new point in the chart
  await attack(a, c, 21, 21);
  await call(d.socket, 'player:concede', { on: true });
  await dash.waitForTimeout(3200);
  assert.equal(await dash.isVisible('#winRecap'), false);
  await attack(b, a, 40, 0);
  await dash.waitForSelector('#winRecap .rec-plot');
  assert.equal(await dash.locator('#winRecap .rec-line').count(), 4);
  assert.equal(await dash.locator('#winRecap .rec-ranks li').count(), 4);
  assert.match(await dash.textContent('#winRecap .rec-hit'), /−40/);
  await dash.waitForTimeout(2500);
  if (process.env.SHOTS) await dash.screenshot({ path: `${process.env.SHOTS}/recap-dash.png` });
  for (const [width, height] of [[1920, 1080], [1024, 600], [600, 1000]]) {
    await dash.setViewportSize({ width, height });
    if (process.env.SHOTS) await dash.screenshot({ path: `${process.env.SHOTS}/recap-${width}.png` });
    const fits = await dash.evaluate(() => [...document.querySelectorAll('.win-label, .win-chip, .rec-card, .rec-plot, .rec-mark, .rec-t, .rec-ranks li')]
      .every((e) => { const r = e.getBoundingClientRect(); return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1; }));
    assert.ok(fits, `everything is on the screen at ${width}×${height}`);
  }
  await call(gm, 'admin:restart');
  await dash.waitForSelector('#winner', { state: 'hidden' });
}));

test('each opponent loses life and conceding: inside a seat of a shared phone', { skip }, () => run(async () => {
  const gm = await admin(srv);
  const p = await phone('shared-drain');
  await join(p, 'Anna');
  await p.click('#waitScreen .seat-add');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.click('#seatBar a');
  await p.click('.seat:nth-child(2) [data-act="join"]');
  await p.waitForSelector('#joinScreen:not(.hidden)');
  await p.fill('#nameInput', 'Ben');
  await p.click('.swatch:not(.taken) >> nth=0');
  await p.click('#joinBtn');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="wait"]');
  await call(gm, 'admin:start');
  await p.waitForSelector('.seat:nth-child(2)[data-mode="game"]');
  const A = '.seat:nth-child(1)';
  await p.click(`${A} [data-f="cmd"]`);
  await p.click(`${A} [data-act="drn-open"]`);
  await p.click(`${A} [data-drn-gain="once"]`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/drain-seat.png` });
  await p.click(`${A} [data-drn-act="send"]`);
  await nextState(gm, (s) => s.players.map((x) => x.life).join() === '41,39');
  await p.click(`${A} [data-f="cmd"]`);
  await p.click(`${A} [data-act="concede"]`);
  await p.click(`${A} [data-act="ask-yes"]`);
  await nextState(gm, (s) => s.players[0].conceded);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/concede-seat.png` });
  await p.click(`${A} .s-back`);
  await nextState(gm, (s) => !s.players[0].conceded);
}));
