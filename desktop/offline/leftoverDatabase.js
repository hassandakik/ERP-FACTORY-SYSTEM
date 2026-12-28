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

/**
 * Ends a database the last session left running because the app was stopped
 * abruptly; it still holds the port. After a power cut only its postmaster.pid is left, and
 * that number may belong to another program by now, so the port decides.
 */
async function stopLeftoverDatabase({ dataDir, port, serverRoot }) {
  if (!fs.existsSync(path.join(dataDir, 'postmaster.pid')) || !(await listening(port))) return;
  const packages = path.join(serverRoot, 'node_modules', '@embedded-postgres');
  const file = process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
  const pgCtl = fs
    .readdirSync(packages)
    .map((name) => path.join(packages, name, 'native', 'bin', file))
    .find((candidate) => fs.existsSync(candidate));
  if (!pgCtl) return;
  await new Promise((resolve) => {
    execFile(pgCtl, ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30'], () => resolve());
  });
}

module.exports = { stopLeftoverDatabase };
