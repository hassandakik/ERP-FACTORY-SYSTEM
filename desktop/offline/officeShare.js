// The office main PC: lets the other PCs on the office network work in this
// PC's copy, so everyone sees the same data without internet.
//
// The ERP server itself stays on 127.0.0.1. This is a small HTTPS door in front
// of it: only addresses of a private (office) network are answered, traffic is
// encrypted with this PC's own certificate, and everyone still signs in.
const http = require('http');
const https = require('https');
const net = require('net');
const os = require('os');

/** Answered here, not by the ERP: tells a PC being paired that it reached the right place. */
const HELLO_PATH = '/office-main-pc';
/** Asked in plain text on the same port: the certificate, which the asking PC checks against its pairing code. */
const CERTIFICATE_REQUEST = 'ERP-OFFICE-CERTIFICATE\n';
const TLS_HANDSHAKE = 0x16;
const FIRST_WORD_MS = 5_000;

const PRIVATE = new net.BlockList();
PRIVATE.addSubnet('10.0.0.0', 8);
PRIVATE.addSubnet('172.16.0.0', 12);
PRIVATE.addSubnet('192.168.0.0', 16);
PRIVATE.addSubnet('169.254.0.0', 16);
PRIVATE.addSubnet('127.0.0.0', 8);
PRIVATE.addSubnet('fe80::', 10, 'ipv6');
PRIVATE.addSubnet('fc00::', 7, 'ipv6');
PRIVATE.addAddress('::1', 'ipv6');

function isOfficeAddress(address) {
  const plain = String(address || '').replace(/^::ffff:/, '').replace(/%.*$/, '');
  const family = net.isIP(plain);
  return family !== 0 && PRIVATE.check(plain, family === 6 ? 'ipv6' : 'ipv4');
}

/** How the other PCs can reach this one: its name, then its office network addresses. */
function officeAddresses(interfaces = os.networkInterfaces(), hostname = os.hostname()) {
  const found = Object.values(interfaces)
    .flat()
    .filter((entry) => entry && entry.family === 'IPv4' && !entry.internal && isOfficeAddress(entry.address))
    .map((entry) => entry.address);
  return [hostname, ...new Set(found)];
}

function forwardedHeaders(req) {
  const headers = { ...req.headers };
  for (const name of Object.keys(headers)) if (/^(x-forwarded-|forwarded$|x-real-ip$)/.test(name)) delete headers[name];
  headers['x-forwarded-for'] = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  headers['x-forwarded-proto'] = 'https';
  return headers;
}

function toServer(req, serverPort) {
  // Never leaves this PC: the other end is the ERP's own server on 127.0.0.1, which has no certificate.
  // nosemgrep: problem-based-packs.insecure-transport.js-node.using-http-server.using-http-server
  return http.request({
    host: '127.0.0.1',
    port: serverPort,
    method: req.method,
    path: req.url,
    headers: forwardedHeaders(req),
    agent: false,
  });
}

function unavailable(res) {
  if (res.headersSent) return res.destroy();
  res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '5' });
  res.end(JSON.stringify({ code: 'OFFICE_MAIN_PC_STARTING' }));
}

function forward(req, res, serverPort, addresses) {
  if (req.url === HELLO_PATH) {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ officeMainPc: true, addresses: addresses() }));
  }
  const upstream = toServer(req, serverPort);
  upstream.on('response', (answer) => {
    res.writeHead(answer.statusCode, answer.rawHeaders);
    answer.pipe(res);
    answer.on('error', () => res.destroy());
  });
  upstream.on('error', () => unavailable(res));
  // A screen closed early must not leave its request running.
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

/** Live updates (WebSocket): the two connections are joined once the server agrees. */
function forwardUpgrade(req, socket, head, serverPort) {
  const upstream = toServer(req, serverPort);
  const drop = () => socket.destroy();
  socket.on('error', () => upstream.destroy());
  upstream.on('error', drop);
  upstream.on('response', drop);
  upstream.on('upgrade', (answer, serverSocket, serverHead) => {
    const lines = [`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}`];
    for (let i = 0; i < answer.rawHeaders.length; i += 2) lines.push(`${answer.rawHeaders[i]}: ${answer.rawHeaders[i + 1]}`);
    socket.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (serverHead.length) socket.write(serverHead);
    if (head.length) serverSocket.write(head);
    serverSocket.on('error', drop);
    serverSocket.on('close', drop);
    socket.on('close', () => serverSocket.destroy());
    serverSocket.pipe(socket).pipe(serverSocket);
  });
  upstream.end();
}

/** The first byte tells who is asking: a browser starting TLS, or a PC that wants the certificate to check it. */
function receive(socket, server, cert) {
  if (!isOfficeAddress(socket.remoteAddress)) return socket.destroy();
  socket.on('error', () => socket.destroy());
  socket.setTimeout(FIRST_WORD_MS, () => socket.destroy());
  socket.once('data', (first) => {
    socket.pause();
    socket.setTimeout(0);
    socket.removeAllListeners('timeout');
    if (first[0] === TLS_HANDSHAKE) {
      socket.unshift(first);
      return server.emit('connection', socket);
    }
    if (first.toString('latin1') === CERTIFICATE_REQUEST) return socket.end(cert);
    socket.destroy();
  });
}

/** Opens the door; resolves once it listens, rejects when the port cannot be used. */
function startOfficeShare({ key, cert, port, serverPort, addresses = officeAddresses, host = '0.0.0.0' }) {
  const server = https.createServer({ key, cert }, (req, res) => forward(req, res, serverPort, addresses));
  server.on('upgrade', (req, socket, head) => forwardUpgrade(req, socket, head, serverPort));
  server.on('tlsClientError', (_error, socket) => socket.destroy());
  const door = net.createServer((socket) => receive(socket, server, cert));
  return new Promise((resolve, reject) => {
    door.once('error', reject);
    door.listen(port, host, () => {
      door.removeListener('error', reject);
      door.on('error', () => undefined);
      resolve({
        port: door.address().port,
        close: () =>
          new Promise((done) => {
            door.close(done);
            server.closeAllConnections();
          }),
      });
    });
  });
}

module.exports = { CERTIFICATE_REQUEST, HELLO_PATH, isOfficeAddress, officeAddresses, startOfficeShare };
