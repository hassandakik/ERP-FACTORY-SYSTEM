// This app's own files in the user-data folder, and the secrets among them,
// stored with the operating system's protected storage (Electron safeStorage).
const { app, safeStorage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const USER_FILE = /^[a-z0-9][a-z0-9-]{0,40}\.(json|bin)$|^pc-database$|^offline-pc\.log$/;

/** One of this app's own files (fixed names only) in the user-data folder. */
function userFile(name) {
  if (!USER_FILE.test(name)) throw new Error('Invalid offline-copy file name');
  return `${app.getPath('userData')}${path.sep}${name}`;
}

/** A secret kept encrypted on disk; created on first use. */
function secret(name, create = () => crypto.randomBytes(32).toString('hex')) {
  const file = userFile(`${name}.bin`);
  if (fs.existsSync(file) && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(fs.readFileSync(file));
  }
  const value = create();
  if (value && safeStorage.isEncryptionAvailable()) fs.writeFileSync(file, safeStorage.encryptString(value));
  return value;
}

function saveSecret(name, value) {
  if (!safeStorage.isEncryptionAvailable()) return;
  fs.writeFileSync(userFile(`${name}.bin`), safeStorage.encryptString(value));
}

/** A secret that is the same for as long as the app runs, even where it cannot be stored. */
const kept = new Map();
function keepSecret(name, create) {
  if (!kept.has(name)) kept.set(name, secret(name, create));
  return kept.get(name);
}

module.exports = { keepSecret, saveSecret, secret, userFile };
