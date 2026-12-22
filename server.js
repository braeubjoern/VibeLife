// VibeLife server: one Express + Socket.IO process holds the whole game.
//
//   /play        player phones (public/play.html, table.js for several players per phone)
//   /dash        dashboard for the TV, /admin game master console (public/index.html, display.js)
//   /about       components and licenses;  /api/join-info  QR code and addresses;  /healthz
//
// The state (players, life, commander damage, turns, settings) lives in memory, is sent to every
// client after each change and saved to STATE_FILE. Players identify by a secret token kept on
// their device; the console needs the admin PIN. Every socket action is written to the action log
// (LOG_DIR). Environment variables: see docs/setup.md. The parts are in server/ (docs/development.md).
'use strict';

const http = require('http');
const { spawn } = require('child_process');
const { PORT, ENV_PIN, PIN_FILE, IN_CONTAINER, OPEN_BROWSER } = require('./server/config');
const { store, flushSave } = require('./server/state');
const { pinStored } = require('./server/pin');
const { lanAddress, ownAddress, pinFromEnvOnly } = require('./server/network');
const { logEvent } = require('./server/log');
const { restartMdns, mdnsGoodbye } = require('./server/mdns');
const { createApp } = require('./server/http');
const { createIo } = require('./server/sockets');

const server = http.createServer(createApp());
createIo(server);

// Opens a URL in the default browser. Failures (e.g. no desktop on a headless server) are ignored.
function openBrowser(url) {
  let cmd, args;
  if (process.platform === 'darwin') { cmd = 'open'; args = [url]; }
  else if (process.platform === 'win32') { cmd = 'cmd'; args = ['/c', 'start', '""', url]; }
  else {
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false; // no desktop
    cmd = 'xdg-open'; args = [url];
  }
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

server.listen(PORT, () => {
  const restore = store.pendingRestore;
  logEvent(restore ? 'started, saved session waits for the game master' : 'started, new session');
  if (restore) {
    const r = restore.state;
    console.log(`Saved session found (${r.players.length} player${r.players.length === 1 ? '' : 's'}, ${r.phase === 'running' ? 'game in progress' : 'lobby'}).`);
    console.log('  → Choose in the game master console: restore it or start a new session.');
  }
  const base = ownAddress() || `http://${IN_CONTAINER ? '<server address>' : lanAddress()}:${PORT}`;
  console.log('VibeLife is running.');
  console.log(`  Game master (laptop):  ${IN_CONTAINER ? base : `http://localhost:${PORT}`}/admin`);
  console.log(`  Dashboard (display):   ${base}/dash`);
  console.log(`  All on one device:     ${base}/`);
  console.log(`  Players:               ${base}/play`);
  if (ENV_PIN) console.log('  Admin PIN:             from the environment variable ADMIN_PIN');
  else if (pinStored()) console.log(`  Admin PIN:             set (forgot it? delete ${PIN_FILE} and restart)`);
  else if (IN_CONTAINER) console.log('  Admin PIN:             none – set the environment variable ADMIN_PIN or INITIAL_PIN (it cannot be set in the console here)');
  else if (pinFromEnvOnly()) console.log('  Admin PIN:             none – with an own https address set the environment variable INITIAL_PIN or ADMIN_PIN');
  else console.log('  Admin PIN:             none yet – set it when you first open the game master console on this computer');
  restartMdns();
  if (OPEN_BROWSER && openBrowser(`http://localhost:${PORT}/admin`)) {
    console.log('  Opening the game master console in the browser (turn off with OPEN_BROWSER=0).');
  }
});

// Stopped as a service (docker stop, systemd, Ctrl+C): write the state, then exit. Not when the
// desktop app loads this file; it saves on quit itself.
if (require.main === module) {
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      flushSave();
      console.log('VibeLife stopped.');
      mdnsGoodbye(() => process.exit(0));
    });
  }
}

module.exports = { flushSave, mdnsGoodbye };
