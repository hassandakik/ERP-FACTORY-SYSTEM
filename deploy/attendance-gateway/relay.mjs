/**
 * Single-terminal TA Push LAN relay. No external dependencies.
 * Run using Node 22+ and a private config file. Never expose this listener to WAN.
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { isIPv4 } from "node:net";

const MAX_BYTES = 128 * 1024;
const allowedPaths = new Set([
  "/iclock/cdata",
  "/iclock/cdata.aspx",
  "/iclock/getrequest",
  "/iclock/getrequest.aspx",
  "/iclock/ping",
  "/iclock/ping.aspx",
]);
function privateIp(ip) {
  if (typeof ip !== "string" || !isIPv4(ip)) return false;
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
const file = process.argv[2];
if (!file) throw new Error("Provide a path to the private gateway JSON configuration.");
const permissions = await stat(file);
if (!permissions.isFile() || (process.platform !== "win32" && permissions.mode & 0o077)) {
  throw new Error("Configuration must be a private regular file (chmod 600).");
}
const config = JSON.parse(await readFile(file, "utf8"));
const { listenHost, listenPort, deviceIp, serial, credential, upstreamOrigin } = config;
const upstream = new URL(upstreamOrigin);
if (
  !privateIp(listenHost) ||
  !privateIp(deviceIp) ||
  listenHost === deviceIp ||
  !Number.isInteger(listenPort) ||
  listenPort < 1024 ||
  listenPort > 65535 ||
  typeof serial !== "string" ||
  !/^[A-Za-z0-9_-]{1,80}$/.test(serial) ||
  typeof credential !== "string" ||
  !/^[a-f0-9]{64}$/.test(credential) ||
  upstream.protocol !== "https:" ||
  upstream.username ||
  upstream.password ||
  upstream.pathname !== "/" ||
  upstream.search ||
  upstream.hash
)
  throw new Error("Invalid gateway configuration.");

function answer(res, status, body) {
  res.writeHead(status, { "content-type": "text/plain", "cache-control": "no-store" });
  res.end(body);
}
const server = http.createServer(async (req, res) => {
  try {
    if (req.socket.remoteAddress !== deviceIp) return answer(res, 403, "Forbidden");
    const url = new URL(req.url, "http://localhost");
    const method = req.method;
    if (
      !allowedPaths.has(url.pathname) ||
      !["GET", "POST"].includes(method) ||
      url.searchParams.getAll("SN").length !== 1 ||
      url.searchParams.get("SN") !== serial
    ) {
      return answer(res, 400, "Invalid request");
    }
    if (
      method === "POST" &&
      (!/^\/iclock\/cdata(?:\.aspx)?$/.test(url.pathname) ||
        url.searchParams.getAll("table").length !== 1 ||
        url.searchParams.get("table") !== "ATTLOG")
    ) {
      return answer(res, 415, "Only attendance records supported");
    }
    const target = new URL(url.pathname, upstream);
    for (const key of ["SN", "options", "table", "Stamp", "pushver", "language"]) {
      const values = url.searchParams.getAll(key);
      if (values.length > 1 || (values[0]?.length ?? 0) > 100) return answer(res, 400, "Invalid parameter");
      if (values.length === 1) target.searchParams.set(key, values[0]);
    }
    let body;
    if (method === "POST") {
      if (req.headers["content-encoding"] && req.headers["content-encoding"] !== "identity") {
        return answer(res, 415, "Unsupported encoding");
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BYTES) return answer(res, 413, "Batch too large");
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
    }
    const result = await fetch(target, {
      method,
      headers: { authorization: "Bearer " + credential, "content-type": "text/plain; charset=utf-8" },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    // ACK only after the upstream committed. A network failure must trigger terminal retry.
    if (!result.ok) return answer(res, result.status, "Retry / check configuration");
    const reply = await result.text();
    if (reply.length > 16384) return answer(res, 502, "Invalid upstream response");
    return answer(res, 200, reply);
  } catch {
    if (!res.headersSent) answer(res, 503, "Retry later");
    else res.destroy();
  }
});
server.requestTimeout = 20000;
server.headersTimeout = 10000;
server.maxConnections = 16;
server.listen(listenPort, listenHost, () =>
  process.stdout.write("Attendance relay listening on its private interface.\n")
);
