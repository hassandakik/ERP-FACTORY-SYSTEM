// What <userData>/offline-pc.json says about this PC's offline copy.
const DEFAULTS = {
  enabled: false,
  entries: false,
  databasePort: 55439,
  serverPort: 5179,
  share: false,
  sharePort: 5180,
  officePc: null,
  signIn: null,
};

const port = (value, fallback) => (Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback);

/** The office main PC this one is paired with (officeClient.js), or null. */
function officePc(saved) {
  const hosts = Array.isArray(saved?.hosts) ? saved.hosts.filter((host) => typeof host === 'string' && host) : [];
  if (!hosts.length || !port(saved.port, 0) || typeof saved.code !== 'string') return null;
  return { hosts, port: saved.port, code: saved.code };
}

function read(text) {
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
}

/**
 * The settings in `text`. A PC keeps an offline copy when this build can
 * (`bundled`), except one that works in the office main PC's and never had its
 * own ("enabled": true), and one set up without it ("offlineCopy": false). The
 * switch older versions had in the menu ("enabled": false) no longer counts.
 */
function parseSettings(text, { bundled = false } = {}) {
  const saved = read(text);
  const office = officePc(saved.officePc);
  const enabled = saved.offlineCopy !== false && (saved.enabled === true || (bundled && !office));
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
    officePc: office,
    // The copy's sign-in: 'needed' (the next start asks for one), 'asked' (it did; not again) or 'ok'.
    signIn: ['needed', 'asked', 'ok'].includes(saved.signIn) ? saved.signIn : DEFAULTS.signIn,
  };
}

module.exports = { parseSettings };
