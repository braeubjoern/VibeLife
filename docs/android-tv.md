# Android TV app

An app for Android TV boxes and TVs (Android 7 and later, ARM) that finds VibeLife servers in the
network and shows the **dashboard** full screen. It can also **run the server itself**, so no
computer is needed. Players keep using their phones as usual.

> [!WARNING]
> **Only tested locally on my own TV & Network**

## Download

`VibeLife-<version>-android-tv.apk` is attached to every release on the
[Releases](https://github.com/braeubjoern/VibeLife/releases/latest) page.

## Install (sideload)

The app is not in the Play Store. Two ways onto the TV:

**With the Downloader app** (from the Play Store on the TV):

1. On the TV: *Settings → Device preferences → Security & restrictions → Unknown sources*, allow *Downloader*.
2. In Downloader enter the APK's download address from the release page.

**With adb from a computer** in the same network:

1. On the TV: *Settings → Device preferences → About*, press *Build* seven times (developer mode).
2. *Developer options*: turn on *USB debugging* / *Network debugging*.
3. On the computer:

```bash
adb connect <tv-address>:5555
adb install -r VibeLife-<version>-android-tv.apk
```

On Android 11+ (wireless debugging) the TV shows its own address and port, and first asks for pairing:
`adb pair <address>:<pairing-port>`, then `adb connect <address>:<port>`.

Updating works the same way; `-r` keeps the app's settings.

## Use

- On start the app searches the network and lists every VibeLife server it finds
  (name, address, version). Choose one with the remote.
- **Enter address** connects by hand, e.g. `192.168.1.20` or `vibelife.local:3000`
  (port 3000 if left out). For an [own address with HTTPS](setup.md#https-with-your-own-domain) type
  `https://` in front, and the TV must trust the certificate.
- The TV's own keyboard opens for the address. The field starts with the TV's own network, e.g.
  `192.168.1.`, so usually only the last number is missing. **Back** closes the keyboard, a second
  **Back** the entry.
- The app always starts with this choice; nothing opens or starts by itself. The last server is
  remembered and selected, so **OK** opens it.
- **Back** on the remote returns from the dashboard to the server list.
- **↻** in the dashboard's top bar reloads it; it is always selected, so **OK** on the remote is enough.
- The dashboard has no fullscreen button in the app (it is full screen already), and its
  addresses and links are plain text: the TV only shows the dashboard.
- If the connection drops the app keeps retrying every few seconds.

## Server on this TV

**Start server on this TV** runs VibeLife on the TV itself (the same server as on a computer, on
Node.js 24 built for Android) and opens its dashboard. Phones join via the QR code as usual.

- **First PIN:** before the first start the app asks for the admin PIN (typed twice with the TV
  keyboard). The server stores only a hash of it, in the app's private storage. The PIN itself is
  not saved anywhere. The game master then logs in on a phone at `/admin`.
- It is remembered like any other server: at the next start of the app **Start server on this TV**
  is selected, so **OK** starts it. While it runs, **Open the dashboard of this TV** opens it again.
  **Stop server on this TV** stops it (the game is saved).
- It runs as a foreground service with a notification and keeps Wi-Fi awake while it runs. Some TVs
  still cut the network in standby: then the server is away until the TV is on again.
- Port 3000; `vibelife.local` works as on a computer ([Setup](setup.md#local-name-vibelifelocal)).
- Game state, PIN and log are in the app's own storage. Uninstalling the app deletes them.
- The first start after installing or updating unpacks the server and takes a little longer.

## How servers are found

1. **Service announcement:** servers announce themselves as `_vibelife._tcp` (DNS-SD over mDNS).
   This needs the local name to be on (see [Setup](setup.md#local-name-vibelifelocal));
   in a container only with host networking.
2. **Fallback scan:** if routers block multicast, the app also checks the addresses of its own
   network on ports 3000–3002 for `/healthz`.

A server on another port or in another subnet can always be entered by hand.

## Build

Needs JDK 17+, Node.js 22+ with npm, the Android SDK (`ANDROID_HOME`) with platform 36 and build
tools, and Node.js for Android (below).

```bash
cd android-tv
./gradlew assembleRelease
```

The APK is in `app/build/outputs/apk/release/`. Version name and code come from `package.json`.
It packs `server.js`, `server/`, `public/`, `gamemodes/` and the used dependency files
(`scripts/stage-server.mjs`) into `assets/server.zip`.

**Node.js for Android:** the server on the TV runs on Node.js built from the official source
(version and SHA-256 in `android-tv/node/node.env`, a current LTS with security updates, with ICU).
`android-tv/node/build.sh` builds it per ABI with the Android NDK; it takes about 2–3 hours per ABI
on 4 cores and needs `clang`, `make`, `python3` and, for 32-bit ARM, `gcc-multilib g++-multilib`:

```bash
ANDROID_NDK_HOME=$ANDROID_HOME/ndk/28.2.13676358 android-tv/node/build.sh arm64-v8a armeabi-v7a
```

The result goes to `android-tv/node/out/<abi>/` (`node`, `libc++_shared.so`). Gradle takes every ABI
it finds there (or in `VIBELIFE_NODE_DIR`) and puts `node` into the APK as `lib/<abi>/libnode.so`,
since Android only runs programs from an app's library folder. The APK with 64- and 32-bit ARM is
about 45 MB. In GitHub Actions, the workflow `android-node.yml` builds Node.js and caches it until
`node.env` or `build.sh` change; the release workflow uses it.

**Signing:** released APKs are signed with a private release key from the repository secrets.
Android only installs an update signed with the same key as the installed app.

- **Releases** need the secrets `VIBELIFE_KEYSTORE_BASE64` (the keystore, base64),
  `VIBELIFE_KEYSTORE_PASSWORD` and `VIBELIFE_KEY_ALIAS`. Without them the release workflow stops,
  and it also checks that the APK is not signed with the debug key.
- **Local and test builds** without a key use the debug key in `android-tv/debug.keystore`.
  That key is public: anyone can sign an APK with it, so it is only for your own testing.
- For a local build with the release key set `VIBELIFE_KEYSTORE` (path),
  `VIBELIFE_KEYSTORE_PASSWORD` and `VIBELIFE_KEY_ALIAS`.

Create the key once, on your own computer (`keytool` comes with Java), and keep the file and the
password safe: without them no update can be shipped any more.
