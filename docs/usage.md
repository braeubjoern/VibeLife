# Usage

VibeLife has three views, all served by the same server:

- **Console** (`/admin`): the game master runs the game.
- **Phones** (`/play`): each player counts their own life.
- **Dashboard** (`/dash`): the scoreboard for the TV.

On this page:

- [Game master console](#game-master-console-admin): [game](#game), [players](#players),
  [table and turns](#table--turn-order), [game settings](#game-settings), [system settings](#system-settings),
  [who wins](#who-wins)
- [Phones](#phones-play): [joining](#joining), [during the game](#during-the-game),
  [direct attack](#direct-attack), [sharing a phone](#sharing-a-phone), [install as app](#install-as-app)
- [Dashboard](#dashboard-dash): [tiles](#tiles), [recap](#recap-after-the-win)

## Game master console (`/admin`)

Log in with the admin PIN. The login lasts until the tab is closed or you press **Log out**.

At the top are three cards:

- **Dashboard**: the address to open on the TV, and whether a dashboard is connected.
- **Players**: the QR code for the phones and the address to type in. When the local name is on and no
  own address is set, `http://vibelife.local:3000/play` shows as a second address (see
  [setup.md](setup.md#local-name-vibelifelocal)).
- **Game status**: lobby or game, number of players, starting player and winner.

**Phones can't connect?** below the cards opens help for the network and the firewall.

During a game the cards fold into one line, **Connect devices**, with the game status and whether a
dashboard is connected. Click it to open them. Back in the lobby they open by themselves.

The sections below follow the console from top to bottom.

### Game

**Open attacks** is a card of its own above this section. It shows only with **Direct attack** on, while
attacks wait for an answer. Each one names both players, the damage, what it would do without a block
("Ben: 40 → 33 life") and whether the defender asks to cancel. **Apply damage** applies it in full, for a
player whose phone is away. **Withdraw** drops the attack.

In the lobby there is one button, **Start game**. It sets everyone's life to the starting life and
draws the starting player at random (if that is turned on in the game settings).

During a game:

- **Draw starting player again** draws a new starting player. Without the automatic draw the button
  is called **Draw starting player**, and turn tracking begins once you press it.
- **New game (same players)** resets all points and draws again.
- **Back to lobby** resets all points. The players stay joined.
- **Roll** with **D6**, **D20** and **Coin** rolls a die or flips a coin for the game master. The
  dashboard shows the result.

### Players

One card per player, in the order they joined:

- Name, colour, avatar and team (1 to 4, or no team). On a narrow screen colour, avatar and team are
  behind **Edit**.
- Life: −5, −1, +1, +5, or type the number.
- **Commander & counters ▼** opens more for this player:
  - **👑 Monarch** and **🏰 Initiative** give the marker to this player. It moves away from whoever
    held it. Click it again to take it back.
  - **… plays two commanders**: the same switch the player has on the phone.
  - Commander damage from each opponent, with two values for an opponent with two commanders.
  - **Poison ☠**, **Commander tax** (in steps of 2, one value per commander) and the player's own
    counters. You can correct them here. Players add and remove their own counters on the phone.
  - **🏳 Concede** and **↩ Back in the game**, for a player whose phone is away.
- **📱 New device** shows a QR code. Scanning it moves the player with all points to the new device
  and logs out the old one. The code works once, for 10 minutes. It also helps a player who lost
  their login.
- **✕** removes the player.

A red ring around the avatar means the player is not connected. Every change made in the console shows
on the dashboard with "· GM".

### Table & turn order

Click a player, then a seat. An occupied seat is swapped. Drag the seats to where people really sit.
The table can be square (default), rectangular or round. Play goes clockwise. The buttons fill empty
seats in join order, clear all seats or spread them evenly again. The seating also decides where
the tiles sit on the dashboard.

With the turn timer:

1. After the start each phone confirms the seating in turn, starting player first. If a player
   reports that the order is wrong, the console shows a notice. Fix the table and click
   **Fix order**. **Skip confirmation** skips this step.
2. The active player ends their turn on the phone. The console has **◀ Back**, **End turn ▶**,
   **Restart timer** and **Confirm order again**. An expired timer blinks. The turn does not end by itself.
3. With a time limit, the active player taps **⚔ Combat phase** to pause the timer (⏸ on all screens)
   and **▶ End combat** to let it run on. The console has the same button. A new turn starts unpaused.

### Game settings

- **Format**: the game modes from `gamemodes/`, such as Commander, Brawl, Two-Headed Giant and the
  20-life formats (see [setup.md](setup.md#game-modes)). Typing another **Starting life** switches
  to a custom format.
- **Turn timer**: off, turns without a time limit, or 1 to 15 minutes per turn.
- **Draw the starting player automatically** (on by default). Turned off, a game starts without a
  starting player.
- **Commander damage also reduces life** (on by default).
- **Direct attack** (off by default): players can send damage to an opponent, who says how much of it
  they block (see [Direct attack](#direct-attack)). Damage that gets through to the monarch or the player
  with the initiative gives that marker to the attacker. Turning it off withdraws all open attacks.
- **Two-Headed Giant: team mates share one life total**. The Two-Headed Giant formats turn it on.
  You can also switch it by hand, and the format then becomes custom. Every life change of a player,
  commander damage included, applies to the whole team. Assign teams under **Players**. The console
  names players without a team. They keep their own life.

**Reset everything** ends the game and logs out all players. Settings and PIN are kept.

### System settings

- **Language**: English or German, for all devices at once.
- **Animations enabled** on the dashboard (on by default).
- **Network name**: the server is also reachable as `http://<name>.local:3000`. The default is
  `vibelife`, empty turns it off. See [setup.md](setup.md#local-name-vibelifelocal).
- **Own address (HTTPS)**: your own domain, e.g. `https://game.example.net`, for the QR codes and
  links. Needs a reverse proxy in the local network, see
  [HTTPS with your own domain](setup.md#https-with-your-own-domain).
- **Change PIN**: current PIN, then the new PIN twice. Other logged-in consoles are logged out. Not
  available when the PIN comes from `ADMIN_PIN` (see [setup.md](setup.md#admin-pin)).

**View log** shows the end of the action log (see [setup.md](setup.md#action-log)). Below it are
**Log out** and a link to **About**.

### Who wins

A player is out at 0 life, at 21 damage from one commander (two commanders count separately), at
10 poison or after conceding. The last player, or the last team with a member left, wins. In
Two-Headed Giant a team is out as soon as one of its players is out, and poison counts for the whole
team (15 is out).

What the TV shows then: [Recap after the win](#recap-after-the-win).

## Phones (`/play`)

### Joining

1. The name field holds a suggested name, such as "Hairbrush Sloth" or "Necromancer Cow". Tapping
   the field clears it, and **🎲** next to it suggests another one. Keep it or type your own.
2. Pick one of the 16 avatars on offer (out of 300). The one that goes with the suggested name comes
   first. As long as you have not typed a name of your own, the name follows the avatar you pick.
3. A free colour is already picked. Tap another one if you like.
4. Tap **Join**. The button stays at the bottom of the screen.

While you wait in the lobby you can **Edit** your entry or **Leave**. New players can only join in
the lobby. The login is stored on the phone and survives reloads and lost connections.

### During the game

At the top is a strip with everyone's life total. Your own life sits big in the middle, with
**−1**, **+1**, **−5** and **+5** below it. Below 30 % of the starting life your avatar looks battered,
with a bandage, blood, a black eye and dizzy stars.

**↶ Undo** appears for 8 seconds after you change one of your own values and takes back that change.
Changes made by the game master cannot be undone here.

- **Commander damage**: the damage you received from each opponent's commander, with − and +
  buttons. The heading shows the highest value, such as "highest 6/21". **I play two commanders**
  gives your opponents a second counter for your second commander.
- **Counters**: **Poison ☠**, **Commander tax** in steps of 2 (one per commander) and up to 3
  counters of your own. Type a name such as "Energy" and tap **+ Counter**. **×** removes one.
  A new game sets all of them to 0 and keeps your own counters.
- **👑 Monarch** and **🏰 Initiative**: tap a chip to take the marker from whoever has it. Tap it
  again to give it back.
- **🎲** next to your name opens **D6**, **D20** and **Coin**. **Cancel** closes it. The die spins on
  every phone, then the result shows for 5 seconds, no matter who rolled. Each player can roll once
  every 2 seconds.
- **Keep screen on** stops the screen from dimming. On iPhone this uses a silent video, which can
  pause music.

With the turn timer, the phone asks you to confirm the seating when it is your turn to do so. When
it is your turn to play, tap **End turn ⏭**. With a time limit, **⚔ Combat phase** pauses the timer
until **▶ End combat**.

#### Each opponent loses life

**💧 Each opponent** takes the life you set (1 to 99) from every opponent still in the game. You gain
nothing, that amount once, or the sum of what they lost. **↶ Undo** takes back everything at once.

Team mates are not opponents. With a shared life total the opposing team loses the amount once per
player. The dashboard shows your name next to the change.

#### Concede

**🏳 Concede** asks once, then you are out. Your tile stays on the dashboard as "Conceded". Your turn
ends and your markers go to the player on turn, or become free without the turn timer. In Two-Headed
Giant the whole team is out.

**↩ Back in the game** takes it back. The turn and the markers stay where they are.

#### Direct attack

Only with **Direct attack** on in the [game settings](#game-settings).

1. The attacker taps **⚔ Attack** below the life buttons and picks the opponent, the damage (1 to 99)
   and how much of it is commander damage. With two commanders they also pick which one dealt it.
2. The defender gets a dialog and sets **Blocked damage** and **Blocked commander damage**. The button
   shows the result, such as "Confirm: −4 life +2 commander damage", or "Confirm: no damage" when
   everything is blocked. **Block everything** fills in both values.
3. After the tap on **Confirm** the rest is taken off. Commander damage also takes life while
   **Commander damage also reduces life** is on. Damage that gets through to the monarch or the player
   with the initiative gives that marker to the attacker.

**Calling it off:** the attacker sees their open attacks below the button, each with **Withdraw**. The
defender's dialog has no close button, but **Ask to cancel** asks the attacker, who then chooses
**Keep attack** or **Cancel attack**. Until they answer, the defender can still block and confirm. If a
phone is away, the game master can confirm or withdraw the attack in the console.

**Undo:** **↶ Undo** on the defender's phone takes back the whole attack, markers included.

**Rules:** one open attack per attacker and defender. You cannot attack yourself, a team mate
(Two-Headed Giant) or a player who is out, and nobody once the game is won. A new game, **Back to
lobby** and **Reset everything** drop all open attacks, and a player who leaves takes theirs along.

### Sharing a phone

A phone starts with one player. **+ Add another player on this device** (before joining or in the
lobby) adds more, up to 4. Each new player joins on their own page in full size.

Afterwards `/play` shows the **table**: one panel per player (two halves, or quarters for 3 or 4
players). Each panel has its own login, life buttons and **↶ Undo**. With **Direct attack** on,
**⚔ Attack** and the block dialog appear inside the panel as well. **⚔ Commander** opens a sheet
inside the panel with commander damage, the two-commanders switch, the markers, **💧 Each opponent**,
**🏳 Concede**, the dice and the counters. All panels start upright. **⟲** turns a panel around for a
player sitting opposite.

**Leave** in a panel, or **Remove this seat from the device**, removes it. With one player left the
phone goes back to the normal view. The bar in the middle (lobby only) adds a player, installs the
app and switches to full screen.

### Install as app

This works best for a shared phone, since the app runs in full screen.

- iPhone/iPad (Safari): Share → **Add to Home Screen**, then open VibeLife from the home screen.
- Android (Chrome): **📲 Install as app**, or the browser menu ⋮ → **Install app**. Over a plain
  http address Chrome only adds a shortcut that opens in the browser. A full-screen app would need
  https, see [HTTPS with your own domain](setup.md#https-with-your-own-domain). **⛶ Full screen**
  helps without it.

## Dashboard (`/dash`)

For the TV. In the lobby it shows the QR code and the players who joined. During the game there is
one tile per player, placed like the seats at the table. Teams share a frame. The title bar shows
the format and, with the turn timer, the round, the active player and the time left.

**⛶ Fullscreen** hides the button and the mouse pointer after 3 seconds. `/` shows the same view
with a **⚙ Game master** button that opens the console in a new tab.

### Tiles

Each tile shows:

- Avatar with a gold rim (red when the player is not connected), name and life. The avatar looks
  battered below 30 % of the starting life.
- Commander damage from each opponent who dealt some. It turns red at 21. For an opponent with two
  commanders it shows both values, such as `3·5`.
- Poison ☠ and the player's own counters once they are above 0. Commander tax shows as "Tax 4"
  next to the name.
- **👑 Monarch** and **🏰 Initiative** for the player who holds them, and **Starting player** or
  **▶ Turn**.
- An open attack on the player, until it is answered: ⚔ with the attacker's avatar and the damage,
  below it "🎖 3 Cmd" for the commander damage in it and "+1 more" when another attack waits. Narrow
  tiles leave out the words. It replaces the latest change.
- The latest change, for 4 seconds: "−5", "+3 ⚔ Thorin" (commander damage from Thorin), "+1 ☠",
  "+2 Tax" or the name of a counter, with "· GM" when the console made it. Taps within 3 seconds
  count as one change.

A roll from a phone or the console shows big in the middle: the die spins, then the result and who
rolled stay for 3 seconds.

Animations: the draw of the starting player, the victory display, blood on damage, sparks on
healing and the spinning die. They are kept light so the display stays smooth. With **Animations
enabled** turned off in the console, there is no blood and no sparks, and rolls show their result
right away.

### Recap after the win

The winner shows at the top and the recap below, until the next game starts:

- The life of every player over the whole game. The avatar stands where the player's line ends.
- How long the game took.
- The biggest hit: the most life lost at once, and who dealt it.
- The placing: the winner, then the others, the last one out first, with the time, by whom, and
  whether by commander damage, poison or conceding. Players who went out together share a place.

VibeLife knows who dealt the damage from direct attacks, commander damage and **💧 Each opponent**. When a
player just counts down their life, no name shows.

## About (`/about`)

Version, license (GPL-3.0), a link to the source code, and all used software and fonts with their
licenses (full texts at `/licenses.txt`). The console links to it at the very bottom. On the phones
the link sits at the bottom of the join and waiting screens, next to **Console**, which opens the
game master console in a new tab.
