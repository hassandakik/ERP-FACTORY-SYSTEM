// A PC that works in the office main PC's copy when the internet is down.
//
// It keeps where the main PC is and its pairing code. The certificate the main
// PC shows must be the one the code names; anything else is refused.
const https = require('https');
const net = require('net');
const { normalizeCode, pairingCode } = require('./officeCertificate');
const { CERTIFICATE_REQUEST, HELLO_PATH } = require('./officeShare');

const DEFAULT_PORT = 5180;
const TIMEOUT_MS = 4_000;

/** "OFFICE-PC", "192.168.1.20" or either with ":port"; null when it is neither. */
function parseAddress(text) {
  const match = /^(?:https:\/\/)?([A-Za-z0-9](?:[A-Za-z0-9.-]{0,252}))(?::(\d{1,5}))?\/?$/.exec(String(text || '').trim());
  if (!match) return null;
  const port = match[2] ? Number(match[2]) : DEFAULT_PORT;
  return port > 0 && port < 65536 ? { host: match[1].toLowerCase(), port } : null;
}

/** The certificate the PC at this address says it has, or null. Not trusted yet. */
function shownCertificate(host, port) {
  return new Promise((resolve) => {
    let text = '';
    const socket = net.connect({ host, port, timeout: TIMEOUT_MS }, () => socket.write(CERTIFICATE_REQUEST));
    socket.setEncoding('latin1');
    socket.on('data', (chunk) => {
      text += chunk;
      if (text.length > 10_000) socket.destroy();
    });
    socket.on('timeout', () => socket.destroy());
    socket.on('error', () => resolve(null));
    socket.on('close', () => resolve(text));
  });
}

function names(code, certificatePem) {
  try {
    return pairingCode(certificatePem) === code;
  } catch {
    return false;
  }
}

/** Asks for the main PC's answer over TLS that accepts this one certificate only. */
function ask(host, port, certificate) {
  return new Promise((resolve) => {
    const req = https.request(
      {
        host,
        port,
        path: HELLO_PATH,
        method: 'GET',
        agent: false,
        timeout: TIMEOUT_MS,
        // No outside authority signs an office PC's certificate; it is its own, whatever name the PC is reached by.
        ca: certificate,
        checkServerIdentity: () => undefined,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          text += chunk;
          if (text.length > 10_000) req.destroy();
        });
        res.on('end', () => {
          try {
            const answer = JSON.parse(text);
            resolve(answer.officeMainPc === true ? answer : null);
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.on('close', () => resolve(null));
    req.end();
  });
}

/** Asks one address whether it is the paired main PC; its answer, or null. */
async function hello(host, port, code) {
  const certificate = await shownCertificate(host, port);
  return certificate && names(code, certificate) ? ask(host, port, certificate) : null;
}

/** `saved`: { hosts, port, code } from offline-pc.json, or null. `save` keeps it. */
function createOfficeClient({ saved = null, save = () => {} } = {}) {
  let paired = saved;
  let host = paired ? paired.hosts[0] : null;
  let reachable = false;

  const url = () => (paired && host ? `https://${host}:${paired.port}` : null);

  /** Looks for the main PC at each address it is known by. */
  async function refresh() {
    if (!paired) return false;
    const answers = await Promise.all(paired.hosts.map((name) => hello(name, paired.port, paired.code)));
    const current = paired.hosts.indexOf(host);
    const found = answers[current] ? current : answers.findIndex(Boolean);
    reachable = found >= 0;
    if (reachable) host = paired.hosts[found];
    return reachable;
  }

  /** Pairs with the main PC at `address`: "ok", or why not. */
  async function pair(address, typedCode) {
    const at = parseAddress(address);
    const code = normalizeCode(typedCode);
    if (!at) return 'address';
    if (!code) return 'code';
    const answer = await hello(at.host, at.port, code);
    if (!answer) return 'unreachable';
    const others = (Array.isArray(answer.addresses) ? answer.addresses : [])
      .map(parseAddress)
      .filter(Boolean)
      .map((entry) => entry.host);
    paired = { hosts: [...new Set([at.host, ...others])].slice(0, 6), port: at.port, code };
    host = at.host;
    reachable = true;
    save(paired);
    return 'ok';
  }

  return {
    enabled: () => paired !== null,
    ready: () => reachable,
    url,
    refresh,
    pair,
    forget() {
      paired = null;
      reachable = false;
      save(null);
    },
    isOfficeUrl(candidate) {
      try {
        const { protocol, hostname, port } = new URL(candidate);
        return Boolean(paired) && protocol === 'https:' && port === String(paired.port) && paired.hosts.includes(hostname);
      } catch {
        return false;
      }
    },
    /** Whether the window may trust this certificate: only the paired main PC's own. */
    trusts(hostname, certificatePem) {
      if (!paired || !paired.hosts.includes(String(hostname).toLowerCase())) return false;
      return names(paired.code, certificatePem);
    },
  };
}

module.exports = { DEFAULT_PORT, createOfficeClient, parseAddress };
