<div align="center">

# 🃏 VibeLife

**A life tracker for TCG nights. Everyone counts their life points on their phone, with a live scoreboard on the big screen.**

[![Release](https://img.shields.io/github/v/release/braeubjoern/VibeLife?color=d4a943&label=release)](https://github.com/braeubjoern/VibeLife/releases/latest)
[![License: GPL-3.0](https://img.shields.io/github/license/braeubjoern/VibeLife?color=2f6fb0)](LICENSE)
[![Container](https://img.shields.io/badge/container-ghcr.io-6b4fb3?logo=docker&logoColor=white)](docs/container.md)
[![Desktop](https://img.shields.io/badge/desktop-untested-c0392b)](docs/desktop.md)

<img src="docs/img/dashboard.webp" alt="The dashboard on the TV: four players with life totals, commander damage, poison, the Monarch and Initiative markers, an open attack and the latest changes" width="820">

</div>

VibeLife runs on one computer or Android TV in your home network. Up to eight players scan a QR code
with their phone and are in the game a few seconds later. Nobody needs an account or an app from a
store, and nothing goes over the internet.

## On the phone

Scan the code, keep the suggested name or type your own, pick an avatar and a colour, and tap **Join**.
There are 300 avatars, from the Hairbrush Sloth to the Necromancer Cow. They look rather battered once
your life gets low.

During the game your life total sits big in the middle. Tap −5, −1, +1 or +5 and the TV shows the
change straight away. Tapped wrong? **↶ Undo** takes back your last change. Below that you track
the commander damage you take from each opponent.

The phone also has the other things that come up at the table:

- **Counters**: poison, commander tax and up to three counters of your own, such as energy.
- **👑 Monarch** and **🏰 Initiative**: tap to take the marker, and everyone sees who holds it.
- **💧 Each opponent**: all your opponents lose life at once, and you gain some if the card says so.
- **⚔ Direct attack** (optional): send damage to an opponent, who says how much of it they block.
- **🎲 Dice**: roll a D6 or a D20, or flip a coin. The TV shows the result to everyone.
- **🏳 Concede**: you are out, but you stay on the TV and can come back in.

<p align="center">
<img src="docs/img/phone-join.webp" alt="Joining on the phone: a suggested name with a dice button, the avatars and the Join button" width="240">&nbsp;&nbsp;&nbsp;<img src="docs/img/phone-game.webp" alt="The phone during a game: life total, life buttons, Undo, Attack, Each opponent, Concede and the markers" width="240">&nbsp;&nbsp;&nbsp;<img src="docs/img/phone-block.webp" alt="An attack on the phone: 7 damage, 3 of it commander damage, with buttons for how much is blocked" width="240">
</p>

## On the TV

The dashboard shows every player with life, commander damage, counters and markers, placed the way you
sit at the table. Each change shows for a few seconds, such as "−3" or "+3 ⚔ Thorin".

When the game is won, a recap follows: everyone's life over the whole game, who knocked out whom, the
biggest hit and how long it took.

<p align="center">
<img src="docs/img/recap.webp" alt="The recap after the win: the winner, a chart with the life of all players, the duration, the biggest hit and the placing" width="720">
</p>

## The game master console

One person runs the evening from a laptop or phone at `/admin`, protected by a PIN. From there you
start the game, draw the starting player, fix a miscount and choose the format: Commander, Brawl,
Two-Headed Giant, a 20-life format or your own starting life. You can also seat players around the
table, put them in teams, hand out the markers, roll dice and switch on a turn timer.

<p align="center">
<img src="docs/img/console.webp" alt="The game master console: game actions with an open attack and dice, and a player with life, markers, commander damage and counters" width="720">
</p>

## What else it does

- Several players can share one phone if not everyone brought theirs.
- If a phone loses the connection, it finds its way back by itself. A player can also move to a new device with a QR code.
- The game survives a restart of the server.
- Every player action is written to a log you can read in the console.
- Your own domain with HTTPS works too, with a reverse proxy in your network.
- English and German.

## Getting started

| Where | How |
|-------|-----|
| macOS, Windows or Linux computer | [Desktop app](docs/desktop.md) from the [Releases](https://github.com/braeubjoern/VibeLife/releases/latest) |
| Android TV | [Android TV app](docs/android-tv.md): shows the dashboard and can run the server itself |
| Server, NAS or Raspberry Pi | [Container](docs/container.md) with Docker |
| Any computer with Node.js | [From source](#run-from-source) |

> [!WARNING]
> **All builds are automatically created and only partially tested**

### Run from source

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/braeubjoern/VibeLife.git
cd VibeLife
npm install
npm start
```

1. The console opens at `http://localhost:3000/admin`. Choose a PIN there.
2. Open the dashboard address shown in the console on your TV.
3. Players scan the QR code, or open `http://vibelife.local:3000/play`. Then press **Start game**.

> [!IMPORTANT]
> This is slopware. Code, design and documentation were written with [Claude Code](https://claude.com/claude-code).
> It was made with good intentions, but you use it at your own risk and without any warranty.
>
> **Only use VibeLife in your local network**, at home or at your club. Please don't make it reachable
> from the internet, neither with port forwarding nor on a public server. Players join without an
> account, so anyone who can reach the server can join. A reverse proxy for
> [HTTPS](docs/setup.md#https-with-your-own-domain) belongs in the local network, too.

## Documentation

- [Usage](docs/usage.md): console, phones and dashboard in detail
- [Setup](docs/setup.md): installation, settings, network, HTTPS, data and security
- [Desktop app](docs/desktop.md): download, use and build
- [Android TV app](docs/android-tv.md): install, finding servers, the server on the TV, build
- [Container](docs/container.md): Docker and Compose on a server in your network
- [Development](docs/development.md): project structure, events, translations, styles and tests

## License

[GPL-3.0](LICENSE)
