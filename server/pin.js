// Admin PIN: from ADMIN_PIN, or set by the game master and stored hashed in PIN_FILE. Wrong PINs
// from one address lock it out for a while.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ENV_PIN, MIN_PIN, PIN_FILE } = require('./config');

function loadPin() {
  try {
    const r = JSON.parse(fs.readFileSync(PIN_FILE, 'utf8'));
    return r && r.salt && r.hash ? r : null;
  } catch {
    return null;
  }
}
let pinRecord = ENV_PIN ? null : loadPin();
const pinMissing = () => !ENV_PIN && !pinRecord;
const pinStored = () => !!pinRecord;
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32);

function checkPin(pin) {
  if (pin === undefined || pin === null || pin === '') return false;
  if (ENV_PIN) {
    const a = Buffer.from(String(pin)), b = Buffer.from(ENV_PIN);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (!pinRecord) return false;
  return crypto.timingSafeEqual(hashPin(pin, Buffer.from(pinRecord.salt, 'hex')), Buffer.from(pinRecord.hash, 'hex'));
}

function savePin(pin) {
  const salt = crypto.randomBytes(16);
  const rec = { salt: salt.toString('hex'), hash: hashPin(pin, salt).toString('hex'), createdAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(PIN_FILE), { recursive: true });
  fs.writeFileSync(PIN_FILE, JSON.stringify(rec), { mode: 0o600 });
  pinRecord = rec;
}

// Checks a new PIN and stores it: null when done, else an error answer for the client.
function setPin(pin) {
  pin = String(pin || '');
  if (pin.length < MIN_PIN) return { error: 'err.pinShort', params: { n: MIN_PIN } };
  if (pin.length > 64) return { error: 'err.pinLong' };
  try {
    savePin(pin);
  } catch (e) {
    return { error: 'err.pinSave' };
  }
  return null;
}

// A first PIN handed over by the program that starts the server (the Android TV app asks for it
// before its first start). Only used while no PIN is stored; it is removed from the environment.
const INITIAL_PIN = process.env.INITIAL_PIN ? String(process.env.INITIAL_PIN) : '';
delete process.env.INITIAL_PIN;
if (pinMissing() && INITIAL_PIN.length >= MIN_PIN && INITIAL_PIN.length <= 64) {
  try {
    savePin(INITIAL_PIN);
  } catch (e) {
    console.error('The first PIN could not be saved:', e.message);
  }
}

// ---------- PIN attempts: after MAX_PIN_FAILS wrong PINs from one address, wait (doubling, max 15 min)
const MAX_PIN_FAILS = 5;
// All devices behind one proxy together. The growing waits keep a single device far below this, so in
// practice only somebody who makes up addresses gets here.
const MAX_PROXY_FAILS = 50;
const pinFails = new Map(); // address -> { count, until }
function pinLockSeconds(addr) {
  const f = pinFails.get(addr);
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0;
}
function pinFailed(addr, max) {
  const f = pinFails.get(addr) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= max) f.until = Date.now() + Math.min(15 * 60, 30 * 2 ** (f.count - max)) * 1000;
  pinFails.set(addr, f);
}

// One login attempt from addr (counted, locked out after too many): { ok } or, while locked, { wait } in seconds.
// via: the address of the connection, another one than addr behind a reverse proxy.
function tryPin(addr, via, pin) {
  const proxy = via !== addr && `proxy ${via}`; // apart from logins from the proxy's own address
  const wait = Math.max(pinLockSeconds(addr), proxy ? pinLockSeconds(proxy) : 0);
  if (wait) return { wait };
  const ok = typeof pin === 'string' && pin.length <= 64 && checkPin(pin);
  if (ok) {
    pinFails.delete(addr);
    pinFails.delete(proxy);
  } else {
    pinFailed(addr, MAX_PIN_FAILS);
    if (proxy) pinFailed(proxy, MAX_PROXY_FAILS);
  }
  return { ok };
}

module.exports = { pinMissing, pinStored, setPin, tryPin };
