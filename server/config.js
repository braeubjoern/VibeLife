// Settings from the environment (see docs/setup.md) and the fixed limits of the game.
'use strict';

const path = require('path');
const AVATARS = require('../public/avatars.js');

const ROOT = path.join(__dirname, '..');

const PORT = Number(process.env.PORT) || 3000;
// A PIN from the environment wins; otherwise the game master sets one on first start (stored hashed in PIN_FILE).
const ENV_PIN = process.env.ADMIN_PIN ? String(process.env.ADMIN_PIN) : null;
const MIN_PIN = 4;
const PUBLIC_URL = process.env.PUBLIC_URL || '';
// An own address such as https://game.example.net (from the console or ALLOWED_HOSTS), without a scheme
// https is meant. Returns 'scheme://host[:port]', '' for none, or null when the value is no address.
function ownUrl(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\/+$/, '');
  if (!s) return '';
  const full = /^[a-z][a-z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`;
  if (full.length > 260 || !/^https?:\/\/[^\s/?#@\\]*[^\s/?#@\\:]$/.test(full)) return null; // no path, query or login
  try {
    const u = new URL(full);
    return /^([a-z0-9]([a-z0-9_-]*[a-z0-9])?)(\.[a-z0-9]([a-z0-9_-]*[a-z0-9])?)*$/.test(u.hostname) ? u.origin : null;
  } catch {
    return null;
  }
}
// Names that only exist in a local network: IP addresses, names without a dot (localhost, router DNS)
// and names with a local ending.
const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.home.arpa', '.internal', '.localdomain', '.fritz.box'];
const localName = (host) => host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || !host.includes('.')
  || LOCAL_SUFFIXES.some((s) => host.endsWith(s));
// Extra names the server may be reached by (besides IP addresses, localhost, names without a dot
// and the local network endings, see hostAllowed): "game.example.net,.myhome" (".x" = any name ending in .x).
// The first own domain (or entry with http:// or https://) is also the address in QR codes and links;
// without a scheme https is meant.
const hostEntries = String(process.env.ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const hostNames = hostEntries.filter((h) => !h.startsWith('.') && ownUrl(h));
const hostOf = (h) => new URL(ownUrl(h)).hostname;
const ALLOWED_HOSTS = [...hostEntries.filter((h) => h.startsWith('.')), ...hostNames.map(hostOf)];
const hostUrl = hostNames.find((h) => h.includes('://') || !localName(hostOf(h)));
// The own address without a setting in the console ('' = none: the network address is used).
const OWN_URL_DEFAULT = PUBLIC_URL.replace(/\/+$/, '') || ownUrl(hostUrl);
// Reverse proxies whose X-Forwarded-For is believed: addresses or networks, "192.168.1.10,172.30.0.0/16".
const TRUSTED_PROXIES = String(process.env.TRUSTED_PROXIES || '').split(',').map((s) => s.trim()).filter(Boolean);
// Set by the Dockerfile: the container's own network address is useless for phones.
const IN_CONTAINER = /^(1|true|yes)$/i.test(process.env.VIBELIFE_CONTAINER || '');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, 'data', 'state.json');
const PIN_FILE = process.env.PIN_FILE || path.join(path.dirname(STATE_FILE), 'admin.json');
// The reverse proxy recognised at a console login (see network.js).
const PROXY_FILE = path.join(path.dirname(PIN_FILE), 'proxy.json');
// Action log: every event of every client, printed and written to LOG_DIR (rotated).
const LOG_DIR = process.env.LOG_DIR || path.join(path.dirname(STATE_FILE), 'logs');
const LOG_MAX_BYTES = Number(process.env.LOG_MAX_BYTES) || 5 * 1024 * 1024; // per file (override for tests)
const LOG_FILES = 10; // vibelife.log + vibelife.1.log … vibelife.9.log
// Local name in the network (mDNS/Bonjour): http://<name>.local. MDNS_NAME is the default, a name
// set in the console wins. Off in a container unless set (it only works there with host networking).
// Returns the name, '' for off, or null when the value is not a valid name.
function mdnsName(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\.local\.?$/, '');
  if (/^(|0|false|no|off)$/.test(s)) return '';
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s) ? s : null;
}
const MDNS_DEFAULT = mdnsName(process.env.MDNS_NAME ?? (IN_CONTAINER ? '' : 'vibelife')) || '';
// Open the console in the default browser on start (OPEN_BROWSER=0 turns it off).
const OPEN_BROWSER = !/^(0|false|no|off)$/i.test(process.env.OPEN_BROWSER || '');
// Game modes: one JSON file each (see gamemodes.js).
const GAMEMODES_DIR = process.env.GAMEMODES_DIR || path.join(ROOT, 'gamemodes');

// Version of this server (package.json). Pages reload when it changes; a saved session from another
// version is not offered for restore.
const VERSION = require('../package.json').version;

const MAX_PLAYERS = 8;
const MAX_TEAMS = 4;
const MAX_NAME = 28;
const PALETTE = [
  { id: 'red', name: 'Red', hex: '#b52a22' },
  { id: 'pink', name: 'Pink', hex: '#b8326a' },
  { id: 'purple', name: 'Purple', hex: '#82309a' },
  { id: 'violet', name: 'Violet', hex: '#5a3aa6' },
  { id: 'indigo', name: 'Indigo', hex: '#2f3f95' },
  { id: 'blue', name: 'Blue', hex: '#1f62b0' },
  { id: 'sky', name: 'Light blue', hex: '#3a8fcf' },
  { id: 'cyan', name: 'Cyan', hex: '#16929e' },
  { id: 'teal', name: 'Teal', hex: '#17705f' },
  { id: 'green', name: 'Green', hex: '#2e7d3a' },
  { id: 'lightgreen', name: 'Light green', hex: '#6b9b2f' },
  { id: 'lime', name: 'Lime', hex: '#a3a52a' },
  { id: 'yellow', name: 'Yellow', hex: '#d4a22a' },
  { id: 'orange', name: 'Orange', hex: '#c8621c' },
  { id: 'brown', name: 'Brown', hex: '#7a4a2a' },
  { id: 'grey', name: 'Grey', hex: '#747a86' },
];
const COLOR_IDS = new Set(PALETTE.map((c) => c.id));
const AVATAR_IDS = new Set(AVATARS.ids);
const TABLE_SHAPES = ['round', 'rect', 'square'];

module.exports = {
  ROOT, PORT, ENV_PIN, MIN_PIN, ownUrl, OWN_URL_DEFAULT, ALLOWED_HOSTS, TRUSTED_PROXIES, localName, IN_CONTAINER, STATE_FILE, PIN_FILE, PROXY_FILE,
  LOG_DIR, LOG_MAX_BYTES, LOG_FILES, mdnsName, MDNS_DEFAULT, OPEN_BROWSER, GAMEMODES_DIR, VERSION,
  MAX_PLAYERS, MAX_TEAMS, MAX_NAME, PALETTE, COLOR_IDS, AVATAR_IDS, TABLE_SHAPES,
};
