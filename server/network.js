// Addresses: which host names the server answers to, which requests come from this machine, and
// the network address other devices can reach it at.
'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { PORT, OWN_URL_DEFAULT, ALLOWED_HOSTS, TRUSTED_PROXIES, PROXY_FILE, localName, IN_CONTAINER, ownUrl } = require('./config');
const { store } = require('./state');

// The own address for QR codes and links, e.g. https://game.example.net: from the console
// (settings.publicUrl) or else PUBLIC_URL or ALLOWED_HOSTS; '' = none.
const ownAddress = () => ownUrl(store.state.settings.publicUrl) || OWN_URL_DEFAULT;
// Its parsed URL and the one from the environment: both stay reachable, so a typo in the console locks nobody out.
function ownUrls() {
  return [ownAddress(), OWN_URL_DEFAULT].flatMap((a) => {
    try { return a ? [new URL(a)] : []; } catch { return []; }
  });
}

// Requests from the server machine itself (the console opens there on start). The Host header
// has to name localhost as well: a web page that rebinds its own domain to 127.0.0.1 (DNS
// rebinding) connects from a local address but keeps its domain in Host. Requests that came
// through a reverse proxy (headers it adds, or a page address other than localhost) are never local.
const isLocalAddress = (a) => /^(::1|127\.\d+\.\d+\.\d+|::ffff:127\.\d+\.\d+\.\d+)$/.test(String(a || ''));
const isLocalHost = (host) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/i.test(String(host || ''));
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded', 'via'];
function isLocalRequest({ address, headers }) {
  if (!isLocalAddress(address) || !isLocalHost(headers.host) || PROXY_HEADERS.some((h) => headers[h])) return false;
  if (!headers.origin) return true;
  try { return isLocalHost(new URL(headers.origin).host); } catch { return false; }
}
// A proxy on this machine that adds none of these headers cannot be told apart from a local browser.
// So with an own https address from the environment the first PIN has to come from there too.
const pinFromEnvOnly = () => OWN_URL_DEFAULT.startsWith('https:');

// ---------- the address of a client, for the PIN lockout
const plainIp = (a) => String(a || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');
const proxies = new net.BlockList();
for (const entry of TRUSTED_PROXIES) {
  const [ip, bits] = entry.split('/');
  try {
    const type = net.isIPv6(ip) ? 'ipv6' : 'ipv4';
    if (bits === undefined) proxies.addAddress(ip, type);
    else proxies.addSubnet(ip, /^\d+$/.test(bits) ? Number(bits) : NaN, type);
  } catch {
    console.warn(`TRUSTED_PROXIES: "${entry.slice(0, 60)}" is not an address or network, ignored.`);
  }
}
// The proxy recognised at a console login (only the latest one), kept over a restart.
let learnedProxy = '';
try {
  const { address } = JSON.parse(fs.readFileSync(PROXY_FILE, 'utf8'));
  if (net.isIP(address)) learnedProxy = address;
} catch { /* none yet */ }
const isProxy = (ip) => net.isIP(ip) !== 0 && (ip === learnedProxy || proxies.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4'));
const forwardedChain = (headers) => String(headers['x-forwarded-for'] || '').split(',').map(plainIp);
// Behind a trusted proxy the last address in X-Forwarded-For that is not a proxy itself (the ones before
// it can be made up by the client). Without one, or from anybody else, the address of the connection.
function clientAddress({ address, headers }) {
  let ip = plainIp(address);
  const chain = forwardedChain(headers);
  while (isProxy(ip) && chain.length) {
    const next = chain.pop();
    if (!net.isIP(next)) break;
    ip = next;
  }
  return ip;
}
// Called after a login with the right PIN: a browser does not send X-Forwarded-For itself, so the
// sender of this connection is a reverse proxy. Without the PIN nobody can enter one.
function learnProxy({ address, headers }) {
  const ip = plainIp(address);
  if (!net.isIP(ip) || isProxy(ip) || !net.isIP(forwardedChain(headers).pop())) return;
  learnedProxy = ip;
  console.log(`Reverse proxy ${ip} recognised: wrong PINs behind it count per device.`);
  try {
    fs.mkdirSync(path.dirname(PROXY_FILE), { recursive: true });
    fs.writeFileSync(PROXY_FILE, JSON.stringify({ address: ip }), { mode: 0o600 });
  } catch (e) {
    console.error('The reverse proxy could not be saved:', e.message);
  }
}

// Only names of the local network: a web page on the internet that points its own domain at the
// server's address (DNS rebinding) sends that domain in Host and is refused. Allowed are IP
// addresses, localhost, names without a dot (router DNS), names ending in a local network domain,
// this computer's name, the own address and ALLOWED_HOSTS. No Host header (old non-browser clients): allowed.
function hostAllowed(hostHeader) {
  if (!hostHeader) return true;
  let host;
  try {
    host = new URL(`http://${hostHeader}`).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return false;
  }
  if (localName(host)) return true;
  if (host === os.hostname().toLowerCase()) return true;
  if (ownUrls().some((u) => u.hostname === host)) return true;
  return ALLOWED_HOSTS.some((a) => (a.startsWith('.') ? host.endsWith(a) : host === a));
}
const refusedHosts = new Set(); // log each refused name once
function refuseHost(host) {
  if (refusedHosts.size < 100 && !refusedHosts.has(host)) {
    refusedHosts.add(host);
    console.warn(`Refused a request for the address "${String(host).slice(0, 100)}": not a name of the local network. Own names: ALLOWED_HOSTS or the own address in the console (docs/setup.md).`);
  }
}

// Same origin only: other web pages must not open a socket to the game (cross-site WebSocket).
// Requests without Origin (non-browser clients) are allowed; they cannot act for a user's browser.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const o = new URL(origin);
    return o.host === req.headers.host || ownUrls().some((u) => u.origin === o.origin);
  } catch {
    return false;
  }
}

// Interface of the default route (Linux): the one phones on the same network can reach.
function defaultRouteInterface() {
  try {
    for (const line of fs.readFileSync('/proc/net/route', 'utf8').split('\n').slice(1)) {
      const [iface, dest] = line.trim().split(/\s+/);
      if (dest === '00000000') return iface;
    }
  } catch { /* not Linux */ }
  return null;
}

// Virtual interfaces of VMs, containers and VPNs: not reachable from phones.
const VIRTUAL_IF = /docker|veth|br-|virbr|vmnet|vbox|lxcbr|lxdbr|podman|cni|flannel|tun|tap|wg|zt|tailscale|utun/i;

function lanAddress() {
  const candidates = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) candidates.push({ name, address: a.address });
    }
  }
  // The default-route interface first, then typical home-network ranges; VM/docker/VPN last.
  const route = defaultRouteInterface();
  const score = (c) =>
    (c.name === route && !VIRTUAL_IF.test(c.name) ? 10 : 0) +
    (/^192\.168\./.test(c.address) ? 3 : /^10\./.test(c.address) ? 2 : /^172\./.test(c.address) ? 1 : 0) -
    (VIRTUAL_IF.test(c.name) ? 5 : 0);
  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] ? candidates[0].address : 'localhost';
}

// This computer's IPv4 addresses that phones can reach (no loopback, VM, Docker or VPN interfaces).
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL_IF.test(name)) continue;
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a);
  }
  return out;
}

// Address other devices (phones, dashboard) can reach this server at.
function baseUrl(hostHeader) {
  const own = ownAddress();
  if (own) return own;
  let host = '', port = String(PORT);
  // Only a plain host[:port] is taken over into links and QR codes.
  const m = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(String(hostHeader || ''));
  if (m) { host = m[1]; if (m[2]) port = m[2]; }
  // If the display was opened via localhost, phones can't use that — use the LAN IP instead.
  // In a container that IP is internal: keep the address the page was opened with.
  let useHost = host;
  if (!host || isLocalHost(host)) useHost = IN_CONTAINER ? host || 'localhost' : lanAddress();
  const portPart = port === '80' ? '' : ':' + port;
  return `http://${useHost}${portPart}`;
}

function joinUrl(hostHeader) {
  return baseUrl(hostHeader) + '/play';
}

module.exports = { isLocalRequest, pinFromEnvOnly, plainIp, clientAddress, learnProxy, hostAllowed, refuseHost, sameOrigin, lanAddress, lanAddresses, ownAddress, baseUrl, joinUrl };
