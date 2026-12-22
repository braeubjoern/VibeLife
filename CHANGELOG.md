# Changelog

Release notes are taken from the section of the version being released.

## 0.4.5

- Avatars: 100 new ones, animals in one of 40 fantasy classes such as the Necromancer Cow or the Warrior Mosquito, holding their gear (shield, bow, lute, broom …), also as suggested names. 16 new animals.
- Every avatar gets a battered picture with bandage, blood, black eye and dizzy stars, shown while a player is below 30 % of the starting life.
- Direct attack: a new game setting. Players send damage, part of it commander damage, to an opponent with **⚔ Attack** on the phone or in the table view. The opponent says how much they block, **Block everything** fills in the full block, and life and commander damage change by the rest. The dashboard shows open attacks on the tile with the attacker's avatar, the damage and the commander damage in it (🎖). The console lists them in their own card with the life before and after and can apply or withdraw them, and **Undo** takes back a whole attack. Damage that gets through to the monarch or the player with the initiative gives that marker to the attacker. The defender can ask to cancel an attack; the attacker keeps or cancels it.
- Each opponent loses life: **💧 Each opponent** on the phone and in the table view takes life from all opponents at once. You gain nothing, the amount once or the sum. **Undo** takes back everything.
- Concede: a player gives up and is out but stays on the dashboard. **Back in the game** takes it back. The console can do both for a player.
- Recap: after the win the dashboard shows the life of all players over the game, the placing with who eliminated whom and how, the biggest hit and the duration.
- HTTPS with your own domain: with a reverse proxy in the local network, enter the address in the console under **Own address (HTTPS)** (or in `ALLOWED_HOSTS`), then log in there once at that address. QR codes and links use it, and VibeLife recognises the proxy by itself. If `ALLOWED_HOSTS` already names an own domain that has no https, write it as `http://name:3000`.
- Dice: the phones and the table view spin the faces before showing the result, like the dashboard. Escape closes the dice sheet.
- Console: during a game the addresses and the QR code fold into one line. **New game** and **Back to lobby** stand apart from the other buttons, **Reset everything** is below the settings. On phones the player cards are shorter, with colour, avatar and team behind **Edit**.
- Phone: the actions below the life buttons share one grid with equal sizes. Your name has more room, the ★ in the top row marks the starting player.
- Dashboard at `/`: **⚙ Game master** opens the console in a new tab instead of over the scoreboard.
- Console: **New phone** is now called **New device**; the hint for a closed game names it.
- Container: `compose.yaml` runs the image read-only, without root and without extra rights.
- Saving: a crash or stop at the wrong moment no longer damages the saved game. A file that cannot be read is kept as `state.json.broken`.
- Behind a reverse proxy wrong PINs count per device, so a single device cannot lock out the game master. The new setting `TRUSTED_PROXIES` is only needed for several proxies in a row.
- With `ALLOWED_HOSTS` or `PUBLIC_URL` set to an https address, the first PIN comes from `INITIAL_PIN` or `ADMIN_PIN`.
- Fixed: the turn no longer goes to an eliminated player when someone is removed or the order is confirmed.
- Fixed: clearing seats while the order is being confirmed goes back to seating and keeps the starting player.
- Fixed: the turn timer of a restored game does not count the time the server was off.
- Fixed: a roll keeps the player's name after they leave. **Undo** no longer reports success when nothing changed. The table view shows "highest" for commander damage in the chosen language.

## 0.4.1

- Counters on the phone: poison (10 is out, 15 for a Two-Headed Giant team), commander tax per commander, and up to 3 own counters with a name. The dashboard shows them, the console can correct them.
- Monarch and Initiative: take or give back the markers on the phone or in the console; the dashboard shows the holder.
- Last change and undo: the dashboard shows each player's latest change, the phone can undo your own last change.
- Dice: D6, D20 and coin from the phone or the console, shown big on the dashboard.
- Android TV: the app always starts with the server choice and no longer opens the last server or starts the server on the TV by itself. The last server is selected, so OK opens it. While the server on the TV runs, **Open the dashboard of this TV** opens it.

## 0.3.4

- Joining: without a name of your own, the name follows the picked avatar. The suggested avatar is the first in the list and no longer shown a second time next to the name. The avatars come before the colours.
- Joining: a free colour is preselected and its name is shown. The colours sit in two rows and **Join** stays at the bottom of the screen.
- Phone: every screen starts at the top. The commander damage panel shows the highest value as "highest n/21". Opponents are shown with a colour dot.
- Dashboard: commander damage is larger and only shown for opponents who dealt damage. Avatars have a gold rim, red when a player is not connected. "free" seats are easier to read.
- Console: players come right after the game actions. **New game** is no longer highlighted during a game. **Reconnect** is now called **New device**.

## 0.3.2

- Avatars reworked. The suggested name on joining comes with a matching avatar.
- About: note that all graphics are AI-generated.

## 0.3.1

- Game settings: a switch for the automatic draw of the starting player (on by default).
- The table in the console is square by default.
- Console: new order. Game, table, game settings (full width), players, system settings and log. **Log out** sits below the log, **About** is a link at the very bottom.
- Desktop app: quitting from the dialog or the tray removes vibelife.local from the network right away. Menus are English until a language is chosen.
- Android TV: removed workarounds for servers before 0.2.7.

## 0.3.0

All changes since 0.2.0.

**Phones**
- Players add fellow players on the same phone themselves (up to 4); a shared phone shows one area per player (table view), each can be rotated.
- New players get a random default name, an animal with an everyday object ("Teapot Badger", "Dachs mit Teekanne"); tapping the field clears it, 🎲 picks another one.
- Version, **About** and **Console** (opens the game master console in a new tab) at the bottom of the page.
- "Install as app" only on phones and tablets, once per screen; the game master button is visible in portrait.

**Game and console**
- **Game modes** are JSON files in `gamemodes/` (name, starting life, shared life, order); own modes there or in `GAMEMODES_DIR`. New: Two-Headed Giant and Two-Headed Giant Commander with shared team life.
- Turn timer can be paused for combat.
- **Change PIN** in the console (System settings); needs the current PIN and logs out other consoles.
- **Action log** of every action in the server output and in rotating files, viewable in the console.
- Console fits narrow screens: fields move below their labels.

**Network**
- Server reachable as `http://vibelife.local:3000`; the name can be changed in the console and with `MDNS_NAME`. A second server takes `vibelife-2.local`.
- Servers announce themselves as `_vibelife._tcp`; `/healthz` reports app, version and local name.
- **Security:** the server only answers to addresses of the local network (IP addresses, `.local`, router names …), so web pages on the internet cannot reach it through a visitor's browser (DNS rebinding). Own names: `ALLOWED_HOSTS`.

**Android TV app (new)**
- Finds VibeLife servers in the network, address entry with the TV keyboard, dashboard full screen with a reload button and lighter effects for smoother animations.
- **Server on the TV:** runs the VibeLife server itself (Node.js 24 LTS built for Android, 64- and 32-bit ARM); asks for the admin PIN before the first start. The APK is about 45 MB.

**Other**
- Icon in the browser tab (favicon).
- Container: `compose.yaml` runs the published image hardened, with the PIN from `.env`.
