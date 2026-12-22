# Container

Runs VibeLife permanently on a server, NAS or Raspberry Pi in your local network (amd64 and arm64).
Local network only, see [Setup → Security](setup.md#security).

## Start

```bash
mkdir vibelife && cd vibelife
curl -O https://raw.githubusercontent.com/braeubjoern/VibeLife/main/compose.yaml
echo "ADMIN_PIN=your-pin" > .env
docker compose up -d
```

`compose.yaml` pulls the published image and keeps the game state in the volume `vibelife-data`.
The container runs without root, with a read-only file system and without extra rights.
In a clone of the repository it can also build the image itself (`docker compose up -d --build`).

Then open `http://<server address>:3000/admin`.

Without compose:

```bash
docker run -d --name vibelife --restart unless-stopped -p 3000:3000 \
  -e ADMIN_PIN=your-pin -v vibelife-data:/data ghcr.io/braeubjoern/vibelife:latest
```

## Settings

| Variable | Note |
|----------|------|
| `ADMIN_PIN` | **Required.** In a container the PIN cannot be set in the console (only "on the server itself" is allowed, and the container sees every browser as remote). `compose.yaml` refuses to start without it. Alternative: `INITIAL_PIN` sets only the first PIN, which can then be changed in the console (remove the `ADMIN_PIN` line from `compose.yaml`). |
| `PUBLIC_URL` | Address in QR codes and links, e.g. `http://192.168.1.20:3000`. Without it the address the console was opened with is used, so open the console via the server address, not `localhost`. |
| `ALLOWED_HOSTS` | More host names, see [setup.md](setup.md#settings). An own domain such as `game.example.net` is also used in QR codes and links, with https (see [HTTPS](setup.md#https-with-your-own-domain)). |
| `TRUSTED_PROXIES` | Address or network of your reverse proxy, so that wrong PINs count per device (see [HTTPS](setup.md#https-with-your-own-domain)). |
| `PORT` | Port inside the container (default `3000`); change the published port in `ports:` instead. |
| `GAMEMODES_DIR` | Own game modes: mount a folder (e.g. `./gamemodes:/gamemodes:ro`) and set `GAMEMODES_DIR=/gamemodes`. Without it the modes in the image are used. |
| `MDNS_NAME` | Local name `http://<name>.local:3000` (see [setup.md](setup.md#local-name-vibelifelocal)). Off in a container by default (`0` in the Dockerfile): it only works with host networking, see below. A name set in the console wins. |

To set one of them, add it under `environment:` in `compose.yaml` and run `docker compose up -d` again.

The image contains only the dependency files the server uses (see
[development.md](development.md#shipped-files-and-licenses)). Game state and PIN data are stored in the
volume at `/data`. The container runs as user `node` (uid 1000), saves the state immediately on
`docker stop` and offers a health check at `/healthz`.

## Local name (`vibelife.local`)

mDNS does not leave Docker's default bridge network. For `http://vibelife.local:3000` the container
needs the host's network (Linux only; not with Docker Desktop on macOS/Windows):

```yaml
services:
  vibelife:
    network_mode: host      # instead of ports:
    environment:
      MDNS_NAME: vibelife
```

The name can also be set in the console (wins, kept in `/data`) or when building your own image:
`docker build --build-arg MDNS_NAME=vibelife .`.

If the server itself runs Avahi (most Linux distributions, many NAS), the simpler way is to let Avahi
publish the name instead: `avahi-publish -a -R vibelife.local <server IP>`, or name the server itself
`vibelife` (then it is `vibelife.local` already).

## Update and backup

```bash
docker compose pull && docker compose up -d        # update
docker compose cp vibelife:/data/state.json .     # backup the game state
docker compose logs -f                            # action log live (also in /data/logs)
```

After a restart the console offers to continue the saved session. A new version starts a new session.
