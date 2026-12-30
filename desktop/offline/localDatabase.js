// The PC's own PostgreSQL, in <userData>/pc-database.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { databaseOptions } = require('./databaseOptions');
const { stopLeftoverDatabase } = require('./leftoverDatabase');
const { serverRoot } = require('./processes');
const { userFile } = require('./userFiles');

/** Starts it, the first time creating it, and returns its address. `onCreated` gets it before it starts, to stop it. */
async function startDatabase({ password, port, onCreated }) {
  // Staged next to the server for this operating system (stage-local-server.mjs).
  const entry = path.join(serverRoot(), 'node_modules', 'embedded-postgres', 'dist', 'index.js');
  const { default: EmbeddedPostgres } = await import(pathToFileURL(entry).href);
  const dataDir = userFile('pc-database');
  const database = new EmbeddedPostgres(databaseOptions({ databaseDir: dataDir, password, port }));
  onCreated(database);
  await stopLeftoverDatabase({ dataDir, port, serverRoot: serverRoot() });
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) await database.initialise();
  await database.start();
  const client = database.getPgClient();
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = 'erp_pc'");
    if (exists.rowCount === 0) await database.createDatabase('erp_pc');
  } finally {
    await client.end();
  }
  return `postgresql://postgres:${encodeURIComponent(password)}@127.0.0.1:${port}/erp_pc`;
}

module.exports = { startDatabase };
