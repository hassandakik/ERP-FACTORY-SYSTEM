// Clears the way for the PC database after the app was stopped abruptly.
const { execFile } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

/** Whether anything listens on this PC's port. */
function listening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => resolve(true));
    socket.once('error', () => resolve(false));
    socket.once('close', () => resolve(false));
    socket.on('connect', () => socket.destroy());
  });
}

/** The bundled packages with the database programs, one per system: windows-x64, darwin-arm64, … */
const PLATFORM_PACKAGE = /^[a-z0-9]+-[a-z0-9]+$/;

/** The pg_ctl staged for this system, or undefined. */
function findPgCtl(serverRoot) {
  const packages = `${serverRoot}${path.sep}node_modules${path.sep}@embedded-postgres`;
  const file = process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
  return fs
    .readdirSync(packages)
    .filter((name) => PLATFORM_PACKAGE.test(name))
    .map((name) => [packages, name, 'native', 'bin', file].join(path.sep))
    .find((candidate) => fs.existsSync(candidate));
}

/**
 * Ends a database the last session left running because the app was stopped
 * abruptly; it still holds the port. After a power cut only its postmaster.pid is left, and
 * that number may belong to another program by now, so the port decides.
 */
async function stopLeftoverDatabase({ dataDir, port, serverRoot }) {
  if (!fs.existsSync(`${dataDir}${path.sep}postmaster.pid`) || !(await listening(port))) return;
  const pgCtl = findPgCtl(serverRoot);
  if (!pgCtl) return;
  await new Promise((resolve) => {
    execFile(pgCtl, ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30'], () => resolve());
  });
}

module.exports = { stopLeftoverDatabase };
