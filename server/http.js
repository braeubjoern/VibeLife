// HTTP: the pages and files, /api/join-info (QR code and addresses) and /healthz.
'use strict';

const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { ROOT, PORT, VERSION } = require('./config');
const { hostAllowed, refuseHost, ownAddress, baseUrl, joinUrl } = require('./network');
const mdns = require('./mdns');

// sendFile with a root: only the part below public/ is checked for dotfiles. The app may live
// under a hidden folder (the Linux AppImage is mounted at /tmp/.mount_…), which would give 404.
const PUBLIC_DIR = path.join(ROOT, 'public');

const qrSvg = (url) => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });

function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (hostAllowed(req.headers.host)) return next();
    refuseHost(req.headers.host);
    res.status(403).type('text/plain').send('VibeLife only answers to addresses of the local network (see ALLOWED_HOSTS in docs/setup.md).');
  });

  // Security headers. Scripts only from the app itself; inline styles are needed (colours are set
  // per element). No framing at all.
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self' ws: wss:; frame-src 'none'; frame-ancestors 'none'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });

  // Pages, scripts and styles are revalidated on every load (ETag), so an update reaches every device
  // at once. Fonts never change and may be cached.
  app.use((req, res, next) => {
    if (!req.path.startsWith('/fonts/')) res.set('Cache-Control', 'no-cache');
    next();
  });
  app.use(express.static(PUBLIC_DIR));
  // Fonts are served locally from the @fontsource packages, so the game works without internet.
  app.use('/fonts', express.static(path.join(ROOT, 'node_modules', '@fontsource'), { maxAge: '30d', immutable: true }));
  // For container health checks and monitoring.
  // Also tells apps that scan the network (Android TV) that this is VibeLife, which version, and its
  // local name.
  app.get('/healthz', (_req, res) => res.json({ ok: true, app: 'vibelife', version: VERSION, name: mdns.status().host }));
  app.get('/play', (_req, res) => res.sendFile('play.html', { root: PUBLIC_DIR }));
  app.get('/about', (_req, res) => res.sendFile('about.html', { root: PUBLIC_DIR }));
  // Same page, different mode: /dash = dashboard (display only, e.g. on the TV), /admin = game master console (laptop).
  app.get(['/dash', '/admin'], (_req, res) => res.sendFile('index.html', { root: PUBLIC_DIR }));

  app.get('/api/join-info', async (req, res) => {
    const url = joinUrl(req.headers.host);
    const svg = await qrSvg(url);
    // The local name (http://vibelife.local:3000/play) as a second way in, typed instead of scanned.
    const host = mdns.status().host;
    const localUrl = host && !ownAddress() ? `http://${host}${PORT === 80 ? '' : ':' + PORT}/play` : null;
    res.json({ url, svg, dashUrl: baseUrl(req.headers.host) + '/dash', localUrl: localUrl !== url ? localUrl : null });
  });

  return app;
}

module.exports = { createApp, qrSvg };
