# Development

One Node.js server (Express 5, Socket.IO 4), static pages with vanilla JavaScript, no database. The
server holds the game state in memory, sends it to all clients after every change and saves it as JSON.

```
server.js             starts the server (also loaded by the desktop app); the parts are in server/
server/
  config.js           environment variables, limits, colours
  gamemodes.js        reads gamemodes/
  state.js            game state: fresh state, load/save, player helpers
  game.js             game rules: turns, life, commander damage, poison, tax, counters, markers, dice, direct attacks
  recent.js           the last score changes (dashboard badges) and undo
  recap.js            course of the game for the recap after it (life totals, who went out how, biggest hit)
  broadcast.js        publicState() and broadcast() to all clients
  clients.js          connected players, one-time codes for "New device"
  pin.js              admin PIN and login attempts
  network.js          allowed host names, LAN address, links for QR codes
  mdns.js             local name <name>.local and DNS-SD
  log.js              action log
  http.js             pages, /api/join-info, /healthz
  sockets/index.js    Socket.IO setup: logging, rate limit, admin check, player removal
  sockets/player.js   phone and dashboard events (player:*, display:hello)
  sockets/admin.js    console events (admin:*)
  sockets/table.js    seats and turns (admin:seat, admin:seatPos, admin:table, admin:turn)
gamemodes/            game modes (formats), one JSON file each, read at start; see gamemodes/README.md
public/index.html     dashboard (/dash), console (/admin), dashboard with a link to the console (/)
  display.js          dashboard: lobby, tiles, change badges, draw and roll overlays
  console.js          game master console (players, table, settings, "New device")
  fx.js               life effects (blood, sparks)
  recap.js            recap under the winner (chart and facts)
public/play.html      phones (/play)
  play.js             join, waiting and game screen of one player
  table.js, shared.js several players on one phone (table view)
  pwa.js              install as app
public/i18n.js        texts EN/DE        ┐
public/common.js      shared helpers     ├ used by browser and server
public/avatars.js     300 avatars        ┘ (animals with a thing or a fantasy class, names, battered pictures)
public/dialog.js      in-page confirm dialog
public/keepawake.js   keep the screen on (Wake Lock, silent-video fallback)
public/sw.js, manifest.webmanifest  web app manifest and service worker for "Install as app"
public/about.html     about page (/about), logic in about.js; licenses.json/.txt are generated
public/css/           built CSS (do not edit), sources in styles/
desktop/              desktop app, see desktop.md
android-tv/           Android TV app (Java, Gradle; server on the TV with Node.js built for Android), see android-tv.md
Dockerfile, compose.yaml  container image, see container.md
test/                 automated tests (below)
scripts/              stage-server.mjs, runtime-files.mjs, prune-deps.mjs, licenses.mjs (below)
licenses/             license texts of the desktop and Android runtimes
```

## Data flow

```mermaid
flowchart TB
  subgraph clients["Devices in the local network"]
    direction LR
    P["📱 Phones<br/>/play"]
    D["📺 Dashboard<br/>/dash (browser or TV app)"]
    A["🎲 Console<br/>/admin"]
  end

  S[("VibeLife server<br/>game state in memory")]

  subgraph disk["Data folder"]
    direction LR
    F["state.json<br/>game and settings"]
    K["admin.json<br/>PIN as hash"]
    L["logs/<br/>action log"]
  end

  G["gamemodes/*.json"]

  P <-- "↓ player:* with token<br/>↑ state" --> S
  D <-- "↓ display:hello<br/>↑ state" --> S
  A <-- "↓ admin:* after PIN login<br/>↑ state, log" --> S

  G -- "read at start" --> S
  S <-- "saved after 300 ms,<br/>loaded at start" --> F
  S <-- "PIN check" --> K
  S -- "one line per action" --> L
```

Every device talks to the server over Socket.IO. Phones, dashboard and console send events, and after
each change the server sends the whole public state back to everyone. That state never contains player
tokens or the PIN. Each phone only gets its own token, when it joins or moves to another phone. The
game state lives in memory and is written to `state.json` shortly after each change, so a restart can
pick it up again.

Inside the server an event takes this path: a handler in `server/sockets/` checks the sender and the
values, `game.js` changes `store.state` (and `recent.js` records score changes), then `broadcast()`
sends `publicState()` to all clients and schedules the save.

## State and events

`server/state.js` holds the game state in `store.state`. A new session replaces the whole object,
so other modules always read it through `store`. The main fields:

| Field | Contents |
|-------|----------|
| `phase` | `'lobby'` or `'running'` |
| `settings` | `format`, `startingLife`, `sharedLife`, `cmdAffectsLife`, `autoStart`, `animations`, `turnTimer` (`null` = off, `0` = no limit, else seconds), `language`, `directAttack`, `mdnsName`, `publicUrl` (own address for QR codes, missing = default) |
| `players` | `id`, `token`, `name`, `color`, `avatar`, `team`, `partner` (two commanders), `life`, `cmd`, `poison`, `tax`, `counters`, `conceded` |
| `startPlayerId`, `round` | starting player; `round` counts the starts, so displays play the draw animation once |
| `table` | `shape` and one seat per player (`x`, `y` from 0 to 1, `pid`) |
| `turn` | `status` (`off`, `seating`, `confirm`, `running`), `order`, `confirmed`, `active`, `startedAt`, `combatAt`, `number`, `issue` |
| `markers` | `monarch`, `initiative`: player id or `null` |
| `recent` | the last score changes, newest last: at least the last 20 and all of the past 10 s, up to 400 (see below) |
| `attacks` | open direct attacks `{ id, from, to, dmg, cmd, slot, at, cancel }`, oldest first (see below) |
| `roll` | the latest roll `{ id, kind, result, by, at }` or `null` |
| `history` | course of the running game for the recap, `null` in the lobby; the pages only get the summary `recap` (see below) |

Players:

- New players come from `newPlayer()` in `server/state.js`. Each has a secret token in the phone's
  `localStorage`. `player:hello` logs in again with it.
- `cmd` maps an opponent's id to the damage received from their commanders, `[first, second]`. The
  second only counts while that opponent plays two commanders (`partner`). `VL.cmdValue(p, id, slot)`
  reads it.
- `tax` has two values, one per own commander. `counters` holds up to 3 entries `{ id, name, value }`.
- `conceded` counts as out in `VL.isDead()`. `game.concede()` also ends the player's turn and passes on
  their markers.

Sending and saving:

- `publicState()` (`server/broadcast.js`) is sent as `state` to everyone: the fields above without
  tokens (`publicPlayer()`), plus palette, formats, limits, server time, local name, own address,
  restore prompt and `pinSetup`.
- Saving is debounced (300 ms). `flushSave()` writes immediately (on `SIGTERM`/`SIGINT` and when
  the desktop app quits).
- A saved session is offered for restore only if the same version wrote it. After an update a new
  session starts and only the settings carry over, completed with defaults for settings the older
  version did not have. So a new state field needs no upgrade code.

### Changes and undo

`server/recent.js` records every change of life, commander damage, poison, tax and own counters that a
player or the console (`by: 'gm'`) made.

- Taps of the same kind on the same target within 3 s merge into one entry. The dashboard shows an
  entry for 4 s.
- `player:undo` reverts the player's own newest entry if it is at most 10 s old. The phone offers it
  for 8 s.
- Entries with the same `group` belong together. They never merge with taps, and undo reverts the
  whole group.

`player:drain` (`n` 1–99, `gain` `none`, `once` or `sum`; `game.drain()`) takes life from
`VL.opponentsOf()`. Its entries share a `group` and carry `drain: true`, so the player who did it can
undo the opponents' entries too (`VL.canUndo()`).

### Direct attacks

On with `settings.directAttack`.

1. `player:attack` adds an entry to `attacks` (`game.attack()`): `dmg` 1–99, `cmd` 0..`dmg` of it
   commander damage, `slot` 2 only with a partner. There is one open attack per `from`→`to`. It is
   refused for yourself, team mates in shared life, players who are out, outside a running game and
   after a win.
2. `player:block` (`block`, `blockCmd`) answers it (`game.answerAttack()`). The entry goes first, so a
   second answer is refused. Then the unblocked rest is applied through `addLife` and `changeCmd` with
   `by` = the defender (`'gm'` for `admin:attackConfirm`), as one `group`. Damage that gets through
   also passes the defender's markers to the attacker.
3. `player:attackCancel` (defender) sets `cancel` on the entry. The attacker answers with
   `player:attackWithdraw` or `player:attackKeep`.

`pruneAttacks()` runs in `broadcast()` and drops attacks that no longer fit (player left or out, game
won, team change, mode off). A new game, back to lobby and reset clear them.

### Recap

`server/recap.js` keeps `history`:

- `points`: life totals, changes within 3 s are one point
- `changes`: what cost life, undone ones are removed
- `outs`: who went out when, how and by whom

`track()` runs in `broadcast()` and compares the state with it. `publicState().recap` is `null` until
the game is won, then `{ ms, points, outs, hit }`. Corrections by the game master are no hits. After a
restart the time the server was off does not count.

### Dice

`roll.by` is a player id or `'gm'`. Each roll gets a higher `id`, so a page animates it only once.
A player can roll once every 2 s.

### Events

Every client event answers `{ ok: true, … }` or `{ error: 'err.code', params }`.

Events, as handled in `server/sockets/`:

| Sender | Events |
|--------|--------|
| Phone | `player:hello`, `player:claim`, `player:join`, `player:update`, `player:leave`, `player:partner`; in the game: `player:life` (±1, ±5), `player:cmd` (±1, `slot` 2 = second commander), `player:poison` (±1), `player:tax` (±2, `slot`), `player:counter` (±1), `player:undo`, `player:drain` (`n`, `gain`), `player:concede` (`on`), `player:attack` (`to`, `dmg`, `cmd`, `slot`), `player:attackWithdraw` (`id`), `player:attackCancel` (`id`), `player:attackKeep` (`id`), `player:block` (`id`, `block`, `blockCmd`), `player:marker` (`kind`, `on`), `player:roll` (`d6`, `d20`, `coin`; also in the lobby); own counters (also in the lobby): `player:counterAdd`, `player:counterRemove`; turns: `player:confirmOrder`, `player:combat`, `player:endTurn` |
| Dashboard | `display:hello` |
| Game master | `admin:auth`, `admin:setupPin` (first start, local only); after the login: `admin:changePin`, `admin:log`, `admin:claimCode`, `admin:restore`, `admin:start`, `admin:restart`, `admin:rerollStart`, `admin:toLobby`, `admin:resetAll`, `admin:settings`, `admin:edit`, `admin:team`, `admin:kick`, `admin:life`, `admin:cmd`, `admin:poison`, `admin:tax`, `admin:counter`, `admin:partner`, `admin:concede` (`id`, `on`), `admin:marker` (`id` `null` = nobody), `admin:attackConfirm` (`id`), `admin:attackWithdraw` (`id`), `admin:roll`, `admin:seat`, `admin:seatPos`, `admin:table`, `admin:turn` |
| Server | `state`, `claimed`, `replaced`, `kicked`, `resession`, `admin:revoked` |

While a saved session waits for the restore decision, the console's game actions are refused with
`err.restoreFirst`. Only `admin:restore` works, besides login, PIN change, log and `admin:claimCode`.

Routes: `/`, `/dash`, `/admin` → `index.html`; `/play` → `play.html`; `/about` → `about.html`;
`/api/join-info` (join URL, QR SVG, dashboard URL); `/healthz` (JSON with app, version and local name,
used by the Android TV app to recognise a server); `/fonts/…` from `node_modules/@fontsource`; everything else from `public/`.

## Security design

- Socket handlers are wrapped: exceptions are logged and answered with `err.invalid`, the server keeps
  running. Rate limit 20 events/s per socket, `maxHttpBufferSize` 64 KB.
- Requests and sockets are answered only for local host names (`hostAllowed()`, see [setup.md](setup.md#security)).
- `allowRequest` accepts sockets only without `Origin`, with the request's own host or with the own
  address. `ownAddress()` in `server/network.js` returns that one: `settings.publicUrl`, else
  `PUBLIC_URL`, else the first own domain in `ALLOWED_HOSTS`.
- `admin:setupPin` requires a loopback address, a `localhost` Host header, no proxy headers and no
  other `Origin`. With an own https address from the environment it is refused (`pinFromEnvOnly()`).
  `INITIAL_PIN` (handed over by the Android TV app) is stored once, only while no PIN exists.
- PIN: scrypt with salt, constant-time compare, lockout after 5 failures per address. `clientAddress()` reads
  `X-Forwarded-For` only from `TRUSTED_PROXIES` and the proxy in `proxy.json`. `learnProxy()` stores that one after
  a login with the right PIN over a connection with this header. All devices behind a proxy together are locked out
  after 50 failures, against made-up addresses.
- `state.json` is written to a temporary file and renamed. An unreadable one is kept as `state.json.broken`.
- All user text is escaped (`VL.esc`) before it goes into HTML; CSP allows scripts only from `'self'`.

## Translations

`public/i18n.js` has one flat dictionary per language (`en`, `de`), placeholders `{name}`. Markup uses
`data-i18n`, `data-i18n-html`, `-placeholder`, `-title`, `-aria`, `-params`; code uses `I18N.t()`.
Server errors are keys, shown with `I18N.err()`. The desktop app has its own `TEXT` table. Missing
keys fall back to English.

## CSS

Tailwind CSS v4. `styles/theme.css` (tokens, base components), `styles/display.css`, `styles/play.css`,
`styles/about.css`.

```bash
npm run build:css   # writes public/css/*.css, commit the result
```

## Shipped files and licenses

`scripts/runtime-files.mjs` finds the dependency files VibeLife really uses: it follows `require()`
from `server.js` through `server/` and adds the Socket.IO browser client and the font files the built
CSS refers to. `scripts/prune-deps.mjs <dir>` deletes everything else from `<dir>/node_modules`
(license files of the kept packages stay). `scripts/stage-server.mjs` (desktop and Android TV builds)
and the container image run it, so they ship about 2.6 MB instead of 18 MB. `test/runtime.test.js` prunes a copy and runs the server and security
tests on it.

`/about` lists VibeLife's license (GPL-3.0, link to the source) and exactly the shipped components
with version and license; `/licenses.txt` holds all license texts. Both come from
`scripts/licenses.mjs` (runtime packages, the compiled Tailwind CSS, Electrobun/Bun and Node.js for Android from `licenses/`):

```bash
npm run licenses    # after changing dependencies, fonts or the version; commit the result
```

A test fails while the files are out of date. The Linux AppImage additionally gets the Debian
copyright files of its bundled libraries (`bundle-linux-libs.mjs`, see desktop.md).

## Testing

Needs Node.js 22 or newer, like the app itself.

```bash
npm test                         # unit, server and security tests (Node test runner, ~15 s)
npx playwright install chromium  # once, for the browser tests
npm run test:e2e                 # browser tests: console, dashboard, phones (~1 min)
npm run test:all                 # both
```

| File | Covers |
|------|--------|
| `test/unit.test.js` | `public/common.js` (elimination incl. poison, winner, table, timer, counters, change and roll texts, attack forms and texts, default names), avatars, translations complete in EN and DE, license files up to date |
| `test/server.test.js` | Rules over Socket.IO: join limits, start, life, commander damage, two commanders, poison, commander tax, own counters, markers, recorded changes and undo, dice, direct attacks (rules, block, markers, asking to cancel, undo group, cleanup, restore), each opponent loses life, conceding, recap, reconnect, claim QR, game master actions, settings, turns, restart and restore, new session after an update |
| `test/runtime.test.js` | The pruned app (only the shipped dependency files) passes the server and security tests |
| `test/log.test.js` | Action log: IP, player, event and result per line, no secrets, rotation at the size limit with at most 10 files |
| `test/rules.test.js` | Turn order with eliminated players, conceding as a team, undo of large groups, seating changes, restored turn timer, saving during a stop |
| `test/security.test.js` | Headers, foreign origin and host names, PIN lockout, first PIN only locally, `INITIAL_PIN`, changing the PIN, own address, hostile payloads, flood limit, oversized messages, file rights |
| `test/gamemodes.test.js` | Bundled game modes, `GAMEMODES_DIR`, invalid and missing mode files |
| `test/mdns.test.js` | Local name, name conflicts (`name-2`), name from the console, service announcement `_vibelife._tcp` |
| `test/e2e/browser.test.js` | Full game in Chromium, device switch, two commanders, shared phone (table), counters, markers, change badges and undo, dice, direct attack (phone, table view, dashboard, console), each opponent loses life, conceding, recap, turn timer, join form, leaving the lobby, install hint, About and Console links, console PIN and firewall hint, reload after an update; fails on script errors or CSP violations |

Every test starts its own server (`test/helpers.js`) on a free port with a temporary state folder.
`CHROMIUM_PATH` points the browser tests at another Chromium binary.

Manual run:

```bash
PORT=3917 STATE_FILE=/tmp/vl/state.json ADMIN_PIN=1234 OPEN_BROWSER=0 npm start
```
