# Setup

On this page: [install](#install-and-start), [admin PIN](#admin-pin), [settings](#settings),
[game modes](#game-modes), [network](#network), [local name](#local-name-vibelifelocal),
[HTTPS](#https-with-your-own-domain), [data and restart](#data-and-restart),
[action log](#action-log), [security](#security)

## Install and start

This is the way with Node.js 22 or newer. The [desktop app](desktop.md), the
[Android TV app](android-tv.md) and the [container](container.md) need no Node.js on your computer.

```bash
git clone https://github.com/braeubjoern/VibeLife.git
cd VibeLife
npm install        # the only step that needs internet
npm start          # Ctrl+C stops the server
```

The server prints its addresses and opens the game master console in the default browser.

Update: `git pull && npm install`, then restart. Permanently on a server: see [Container](container.md).

## Admin PIN

- On first start the console asks for a PIN (min. 4 characters). It can only be set on the server
  computer itself (`http://localhost:…`).
- Stored as a salted scrypt hash in `admin.json` next to the game state.
- Change it in the console under *System settings → Change PIN* (needs the current PIN; other logged-in consoles are logged out).
- Forgot it: delete `admin.json` and restart.
- `ADMIN_PIN` sets a fixed PIN; setup, *Change PIN* and `admin.json` are then ignored.
- After 5 wrong PINs from one address, logins from it are blocked for 30 s, doubling up to 15 min.

## Settings

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | `3000` | Server port |
| `ADMIN_PIN` | – | Fixed admin PIN |
| `INITIAL_PIN` | – | First PIN, stored (hashed) only while none is set; can be changed in the console later. Used by the Android TV app |
| `PUBLIC_URL` | – | Address for QR codes and links, e.g. `http://192.168.1.20:3000` (if the detected one is wrong). An own address set in the console wins |
| `ALLOWED_HOSTS` | – | More names the server may be reached by, comma-separated: `game.example.net` or `.myhome` (every name ending in `.myhome`). Needed only for names outside the local network endings, see [Security](#security). The first own domain also becomes the address in QR codes and links, see [HTTPS](#https-with-your-own-domain) |
| `TRUSTED_PROXIES` | – | Rarely needed, VibeLife recognises one reverse proxy by itself. For several in a row: their addresses or networks, comma-separated (`192.168.1.10,172.30.0.0/16`), see [HTTPS](#without-the-console) |
| `STATE_FILE` | `data/state.json` | Game state |
| `PIN_FILE` | `admin.json` next to `STATE_FILE` | PIN hash |
| `LOG_DIR` | `logs/` next to `STATE_FILE` | Action log |
| `OPEN_BROWSER` | on | `0` = don't open the console on start |
| `MDNS_NAME` | `vibelife` (off in a container) | Local name in the network: `http://<name>.local:<port>`; `0` = off. A name set in the console wins. See [Local name](#local-name-vibelifelocal) |
| `GAMEMODES_DIR` | `gamemodes/` | Folder with the game modes, see [Game modes](#game-modes) |

## Game modes

The formats offered in the console are JSON files in `gamemodes/`, one per mode, read at start.
Change or add a file and restart the server; fields and rules: [gamemodes/README.md](../gamemodes/README.md).

## Network

Server, TV and phones must be on the same network (not a guest Wi-Fi). The QR code uses the address
of the network interface with the default route; VM bridges, Docker and VPN interfaces are skipped.

If phones cannot load the page while the computer can:

1. Check the address in the QR code; set the own address in the console or `PUBLIC_URL` if it is wrong.
2. Allow incoming connections on the port:
   - Ubuntu/Mint/Debian (ufw): `sudo ufw allow 3000/tcp`
   - Fedora (firewalld): `sudo firewall-cmd --add-port=3000/tcp --permanent && sudo firewall-cmd --reload`
   - macOS/Windows: allow Node.js or VibeLife when asked.

The console shows the same help under **Phones can't connect?**.

### Local name (`vibelife.local`)

Besides the IP address, the server is reachable as **`http://vibelife.local:3000`** (`/play` for
phones, `/dash` for the TV), without any setup on the router: the server answers name queries in the
local network itself (multicast DNS, also known as Bonjour/Zeroconf). The console shows this
address below the QR code; the QR code keeps the IP, which works on every device.

- Works on iPhone/iPad, macOS, Windows 10/11, Linux with Avahi (usually preinstalled) and Android 12
  or newer. Older Android devices may not resolve `.local` names: use the QR code or the IP there.
- Needs UDP port 5353 in the firewall, e.g. `sudo ufw allow 5353/udp` or
  `sudo firewall-cmd --add-service=mdns --permanent && sudo firewall-cmd --reload`. Some routers
  block it in guest networks or with client isolation.
- If another device already uses the name (e.g. a second VibeLife server in Docker), the server takes
  the next free one (`vibelife-2.local`, …) and shows it in the console and the server output. It asks
  three times before using a name and checks again a few seconds later, so a lost Wi-Fi packet does
  not lead to two servers with the same name. The server that had the name first keeps it.
- The server also announces itself as the service `_vibelife._tcp` (DNS-SD, with port and version),
  so apps find every VibeLife server in the network without typing an address. `/healthz` answers
  with the version and the local name as well.
- On macOS the server only sees the other devices' answers with the permission *Privacy & Security →
  Local Network* (for the VibeLife app, or for Terminal when started with `npm start`).
- **Change the name** in the console under *System settings → Network name* (e.g. `spieleabend` →
  `http://spieleabend.local:3000`; empty = off). It takes effect at once and is kept across restarts
  and updates. The hint below the field shows the address or why the name is not available.
- Or with the environment variable `MDNS_NAME=spieleabend` (`MDNS_NAME=0` = off). That is only the
  default: a name set in the console wins.
- The port stays part of the address. Without it (`http://vibelife.local`) only with `PORT=80`, which
  needs admin rights on Linux and macOS.
- mDNS only works for names ending in `.local`; devices look up every other name (such as
  `vibe.life`) with normal DNS on the internet. For a name without `.local`, use the router instead:
  many routers know their devices by host name (Fritz!Box: name the server computer `vibelife`, then
  `http://vibelife.fritz.box:3000`), or add a local DNS entry (Fritz!Box, Pi-hole, OpenWrt).

### HTTPS with your own domain

VibeLife itself speaks plain http. With a reverse proxy **in the local network** (Caddy, nginx,
Traefik, Nginx Proxy Manager …) it is reachable as `https://game.example.net`, for example. Browsers
then allow what needs https, such as installing the phone page as an app in Chrome.

1. Let the domain point to the **local** address of the proxy, in the router, Pi-hole or your DNS
   (`game.example.net` → `192.168.1.10`). Do not open a port on the router.
2. Give the proxy a certificate the phones trust. Without access from the internet, Let's Encrypt
   issues one with the DNS challenge.
3. Pass requests on to VibeLife, with WebSockets and the original host name. Caddy:

   ```
   game.example.net {
     tls /certs/game.pem /certs/game.key
     reverse_proxy 192.168.1.20:3000
   }
   ```

   nginx, in the `server` block with the certificate:

   ```
   location / {
     proxy_pass http://192.168.1.20:3000;
     proxy_http_version 1.1;
     proxy_set_header Host $http_host;
     proxy_set_header Upgrade $http_upgrade;
     proxy_set_header Connection "upgrade";
     proxy_set_header X-Forwarded-For $remote_addr;
   }
   ```

4. Open the console as before, by IP address, and enter `https://game.example.net` under
   *System settings → Own address (HTTPS)*.
5. Open the console once at `https://game.example.net` and log in. This shows that the domain and the
   certificate work. VibeLife also recognises the proxy, and wrong PINs then count per device.

From then on the QR codes (also the one for a new device) and all links use this address. The IP
address keeps working, so you can correct a wrong entry there. The local name keeps working too, the
console just no longer shows it.

- Without `https://` in front, https is meant. For a domain without https write
  `http://game.example.net:3000`. A port is possible (`https://game.example.net:8443`),
  a path is not.
- A phone that joined under the old address counts as a new device under the new one. Set the address
  before the players join, or use **New device** in the console.
- Until the first login through the proxy, 5 wrong PINs block the login for everybody behind it for a
  while. If the proxy gets another address, log in through it again. The proxy must set
  `X-Forwarded-For` itself, as in the examples above.

#### Without the console

The address can also come from the [settings](#settings) at the start:

- `PUBLIC_URL=https://game.example.net` or `ALLOWED_HOSTS=game.example.net`. The address in the console
  wins over `PUBLIC_URL`, and that over `ALLOWED_HOSTS`. An empty field goes back to them.
- In `ALLOWED_HOSTS` only an own domain changes the QR code. IP addresses, local names such as
  `vibelife.fritz.box` and endings such as `.myhome` do not.
- With an https address in one of them, the first PIN cannot be set in the console. Start the server
  once with `INITIAL_PIN`, or use `ADMIN_PIN`.
- `TRUSTED_PROXIES` is only needed for several proxies in a row. Enter their addresses as VibeLife
  sees them (the IP in front of `fwd` in the log), not a network that contains the phones: they could
  then make up their address.

## Data and restart

| File | Contents |
|------|----------|
| `data/state.json` | Players, points, settings, table, turns (also the players' login tokens) |
| `data/admin.json` | PIN hash |
| `data/proxy.json` | Address of the recognised reverse proxy |

The files are written with owner-only permissions. Back up by copying `data/`.

After a restart with saved players, the console asks: **restore last session** (everyone back in
their seat) or **start new session** (players join again). Settings are kept either way.

**After an update** (another version in `package.json`) a new session always starts; settings and table
shape are kept, players join again. Open pages notice the new version on their next connection, fetch
their files again past the browser cache and reload once. Pages, scripts and styles are sent with
`Cache-Control: no-cache`, so every load checks for a newer file.

## Action log

Every action of every device is printed in the server console and written to `data/logs/vibelife.log`:
time, IP address, who (player with name and id, `admin`, `dashboard` or `guest`), event, its data,
the result and, for life changes, the new life total. Connects are logged with the client's version
(the files the browser loaded) and the server's, disconnects too; the server logs its start and every
new or restored session with its version and the Node.js version. In the console, **View log** (at
the bottom) shows the last 200 KB of the current file.

```
2026-12-13T19:00:01.004Z server started, new session (server v0.2.2, Node v22.12.0)
2026-12-13T19:03:58.120Z 192.168.1.23 connected (client v0.2.2, server v0.2.2; Mozilla/5.0 (iPhone; …)
2026-12-13T19:04:12.331Z 192.168.1.23 player "Anna" (dc3b84b7) player:life {"delta":-5} → ok → life 35
2026-12-13T19:04:15.902Z 192.168.1.10 admin admin:kick {"id":"a81f02c4 \"Ben\""} → ok
```

- PINs, login tokens and reconnect codes are replaced by `***`.
- At 5 MB the file is renamed to `vibelife.1.log` (older ones move up); at most 10 files
  (`vibelife.log` … `vibelife.9.log`), so the log never takes more than 50 MB. The oldest file is deleted.
- Files are owner-only. They contain IP addresses and player names: personal data, keep them local.

## Security

**VibeLife should only run in a local network** that you trust (at home, at the club). Do not make it
reachable from the internet: no port forwarding on the router, no proxy that is reachable from outside,
no public server. A reverse proxy for [HTTPS](#https-with-your-own-domain) belongs in the local
network, too.

Anyone who can reach the server can join as a player before the start. Game master actions need the
PIN. Built-in protection against mistakes and misbehaving devices in the local network:

- Only addresses of the local network are answered: IP addresses, `localhost`, names without a dot
  (e.g. `vibelife` from the router), names ending in `.local`, `.lan`, `.home`, `.home.arpa`,
  `.internal`, `.localdomain` or `.fritz.box`, the computer's own name, the own address from the
  console, `PUBLIC_URL` and `ALLOWED_HOSTS`. Other names get `403`: a web page on the internet that
  points its own domain at the server (DNS rebinding) cannot reach it through a visitor's browser. The
  server output names each refused address once.
- PIN attempts are rate-limited per address (see above).
- Sockets are only accepted from the app's own origin (or the own address), so other web pages cannot
  connect through a visitor's browser.
- The first PIN can only be set on the server itself (local address and `localhost` Host header).
- Content Security Policy (scripts only from the app), `nosniff`, no framing (no page can embed VibeLife).
- Max. 20 socket events per second per connection, messages up to 64 KB; invalid input is rejected
  without stopping the server.

Keep the network itself trusted, too: no guest Wi-Fi shared with strangers, and a PIN that is not
easy to guess.
