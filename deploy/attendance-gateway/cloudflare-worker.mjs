// Cloudflare Worker for the registered terminal. Set the two secrets in Cloudflare,
// never in source. No logging, no storage, no forwarding of enrollment credentials.
const MAX_BYTES = 128 * 1024;
const SERIAL = "UQV6261601614";
const ERP = "https://www.hmdinternationalgroup.com";
const answer = (status, body) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
const pinPattern = /^[A-Za-z0-9_-]{1,64}$/;

async function boundedText(request) {
  if (!request.body) return "";
  if (request.headers.get("content-encoding") && request.headers.get("content-encoding") !== "identity")
    throw Error("encoding");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    result = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw Error("size");
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

export function directoryRecords(body, table) {
  const lines = body
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter(Boolean);
  if (!lines.length || lines.length > 1000) throw Error("directory size");
  const ids = new Set();
  return lines.map((line) => {
    const prefix = /^(?:USERINFO|USER)\s+/.exec(line);
    if (!prefix && !(table === "USERINFO" && line.startsWith("PIN="))) throw Error("not directory");
    const fields = new Map();
    for (const field of line.slice(prefix?.[0].length ?? 0).split("\t")) {
      const match = /^([A-Za-z][A-Za-z0-9]*)=(.*)$/.exec(field);
      if (!match || fields.has(match[1].toLowerCase())) throw Error("invalid directory field");
      const key = match[1].toLowerCase();
      // Only known text personnel fields are tolerated. Never accept template/photo records.
      if (
        ![
          "pin",
          "name",
          "pri",
          "privilege",
          "passwd",
          "password",
          "card",
          "grp",
          "group",
          "tz",
          "timezone",
          "verify",
          "vicecard",
          "startdatetime",
          "enddatetime",
          "validcount",
        ].includes(key)
      )
        throw Error("unsupported personnel field");
      fields.set(key, match[2]);
    }
    const deviceUserId = fields.get("pin");
    const name = fields.get("name")?.trim();
    if (
      !pinPattern.test(deviceUserId ?? "") ||
      name === undefined ||
      name.length > 100 ||
      /[\p{Cc}\p{Cf}]/u.test(name) ||
      ids.has(deviceUserId)
    )
      throw Error("invalid directory identity");
    ids.add(deviceUserId);
    return { deviceUserId, name };
  });
}

export function normalizeAttendance(body) {
  return body
    .split(/\r?\n/)
    .map((line) => {
      if (!line) return line;
      const fields = line.split("\t");
      if (fields.length === 11 && fields.slice(7).every((field) => /^\d{0,10}$/.test(field)))
        return fields.slice(0, 7).join("\t");
      if (fields.length > 7) throw Error("unsupported attendance fields");
      return line;
    })
    .join("\n");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz" && request.method === "GET") return answer(200, "attendance-relay-ready");
    if (!env.DEVICE_PATH_TOKEN || !/^[a-f0-9]{64}$/.test(env.ERP_DEVICE_CREDENTIAL ?? ""))
      return answer(503, "Unavailable");
    const prefix = "/" + env.DEVICE_PATH_TOKEN;
    if (!url.pathname.startsWith(prefix + "/")) return answer(404, "Not found");
    const path = url.pathname.slice(prefix.length);
    const match = /^\/iclock\/(cdata|getrequest|ping|devicecmd)(?:\.aspx)?$/.exec(path);
    if (!match || url.searchParams.getAll("SN").length !== 1 || url.searchParams.get("SN") !== SERIAL)
      return answer(403, "Forbidden");
    if (!["GET", "POST"].includes(request.method)) return answer(405, "Method not allowed");
    const endpoint = match[1];
    const target = new URL(path, ERP);
    for (const key of ["SN", "options", "table", "Stamp", "pushver", "language", "INFO"]) {
      const values = url.searchParams.getAll(key);
      if (values.length > 1 || (values[0]?.length ?? 0) > 100) return answer(400, "Invalid parameter");
      if (values.length) target.searchParams.set(key, values[0]);
    }
    const auth = async (destination, method, body) =>
      fetch(destination, {
        method,
        headers: { authorization: "Bearer " + env.ERP_DEVICE_CREDENTIAL, "content-type": "text/plain; charset=utf-8" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    const ping = () => auth(new URL("/iclock/ping?SN=" + SERIAL, ERP), "GET");
    try {
      let body;
      let count;
      if (request.method === "POST") {
        if (endpoint !== "cdata" && endpoint !== "devicecmd") return answer(415, "Unsupported request");
        body = await boundedText(request);
        const table = target.searchParams.get("table");
        if (endpoint === "devicecmd" || table === "options") {
          const result = await ping();
          return result.ok ? answer(200, "OK") : answer(result.status, "Retry later");
        }
        if (table === "ATTLOG") body = normalizeAttendance(body);
        else if (table === "OPERLOG" || table === "USERINFO") {
          const users = directoryRecords(body, table);
          count = users.length;
          body = JSON.stringify(users);
          target.searchParams.set("table", "USERDIRECTORY");
        } else return answer(415, "Unsupported records");
      } else {
        if (endpoint === "devicecmd") return answer(405, "Method not allowed");
        if (endpoint === "getrequest") target.searchParams.set("directory", "1");
      }
      const result = await auth(target, request.method, body);
      if (!result.ok) return answer(result.status, "Retry later");
      let reply = await result.text();
      if (reply.length > 16384) return answer(502, "Invalid response");
      if (count !== undefined && reply.trim() !== `OK: ${count}`) return answer(502, "Retry later");
      if (endpoint === "cdata" && request.method === "GET" && target.searchParams.get("options") === "all") {
        reply = reply
          .replace(/^TransFlag=.*$/m, "TransFlag=100000000000")
          .replace(/^ErrorDelay=.*$/m, "ErrorDelay=15")
          .replace(/^Delay=.*$/m, "Delay=15");
      }
      if (endpoint === "getrequest" && reply.trim() !== "OK" && !/^C:\d+:DATA QUERY USERINFO\n?$/.test(reply))
        return answer(502, "Invalid command");
      return answer(200, reply);
    } catch {
      return answer(503, "Retry later");
    }
  },
};
