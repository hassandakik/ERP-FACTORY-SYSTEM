// What <userData>/offline-pc.json says about this PC's offline copy.
const DEFAULTS = { enabled: false, entries: false, databasePort: 55439, serverPort: 5179 };

/** The settings in `text`; off when it is missing or not readable. */
function parseSettings(text) {
  let saved;
  try {
    saved = JSON.parse(text) || {};
  } catch {
    return { ...DEFAULTS };
  }
  const enabled = saved.enabled === true;
  return {
    enabled,
    // Work is saved on the PC and sent to the cloud (needs OFFLINE_BROWSER_SYNC_ENABLED=1
    // there; until then it waits). "entries": false makes a PC view only.
    entries: enabled && saved.entries !== false,
    databasePort: Number.isInteger(saved.databasePort) ? saved.databasePort : DEFAULTS.databasePort,
    serverPort: Number.isInteger(saved.serverPort) ? saved.serverPort : DEFAULTS.serverPort,
  };
}

module.exports = { parseSettings };
