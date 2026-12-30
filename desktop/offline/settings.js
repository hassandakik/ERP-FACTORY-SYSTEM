// What <userData>/offline-pc.json says about this PC's offline copy.
const DEFAULTS = {
  enabled: false,
  entries: false,
  databasePort: 55439,
  serverPort: 5179,
  share: false,
  sharePort: 5180,
  officePc: null,
};

const port = (value, fallback) => (Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback);

/** The office main PC this one is paired with (officeClient.js), or null. */
function officePc(saved) {
  const hosts = Array.isArray(saved?.hosts) ? saved.hosts.filter((host) => typeof host === 'string' && host) : [];
  if (!hosts.length || !port(saved.port, 0) || typeof saved.code !== 'string') return null;
  return { hosts, port: saved.port, code: saved.code };
}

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
    databasePort: port(saved.databasePort, DEFAULTS.databasePort),
    serverPort: port(saved.serverPort, DEFAULTS.serverPort),
    // This PC is the office main PC: others on the office network work in its copy.
    share: enabled && saved.share === true,
    sharePort: port(saved.sharePort, DEFAULTS.sharePort),
    officePc: officePc(saved.officePc),
  };
}

module.exports = { parseSettings };
