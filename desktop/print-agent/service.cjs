const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const VERSION = "1.0.2";
const MM = Object.freeze({
  A4: [210, 297],
  A5: [148, 210],
  sticker: [76.2, 50.038],
});
const ORIGINS = [
  "https://hmdinternationalgroup.com",
  "https://www.hmdinternationalgroup.com",
  "https://erp-pos-system-copy.onrender.com",
];
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const random = () => crypto.randomBytes(32).toString("hex");
const fail = (status, message) => Object.assign(new Error(message), { status });
function openState(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const state = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : { pairs: {}, jobs: {} };
  function save() {
    const tmp = file + ".tmp";
    const fd = fs.openSync(tmp, "w", 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(state));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  }
  for (const job of Object.values(state.jobs)) {
    if (job.state === "queued") {
      job.state = "rejected";
      job.message = "Agent restarted before submission.";
    }
    if (job.state === "submitting") {
      job.state = "uncertain";
      job.message = "Agent restarted during submission; inspect printer queue.";
    }
  }
  save();
  return { state, save };
}
function validatePages(format, pages) {
  if (
    typeof format !== "string" ||
    !Object.hasOwn(MM, format) ||
    !Array.isArray(pages) ||
    !pages.length ||
    pages.length > 60
  )
    throw fail(400, "Invalid label format or page count.");
  const [w, h] = MM[format].map((v) => Math.round((v * 300) / 25.4));
  for (const page of pages) {
    if (
      typeof page !== "string" ||
      page.length > 22_369_624 ||
      page.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(page)
    )
      throw fail(400, "Invalid PNG encoding.");
    const b = Buffer.from(page, "base64");
    if (
      b.length < 33 ||
      b.length > 16 * 1024 * 1024 ||
      b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      b.toString("ascii", 12, 16) !== "IHDR" ||
      Math.abs(b.readUInt32BE(16) - w) > 3 ||
      Math.abs(b.readUInt32BE(20) - h) > 3
    )
      throw fail(400, "Invalid PNG or label dimensions.");
  }
}
function createService({
  file,
  backend,
  port = 17843,
  dev = false,
  now = Date.now,
}) {
  const { state, save } = openState(file);
  let code,
    expires = 0,
    attempts = 0,
    active = 0,
    updating = false,
    queue = Promise.resolve();
  const csrf = random();
  const allowed = (origin) =>
    ORIGINS.includes(origin) ||
    (dev && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || ""));
  const publicJob = (j) => ({ id: j.id, state: j.state, message: j.message });
  const local = () => "http://127.0.0.1:" + server.address().port;
  function enqueue({ id, format, printer, pages }, pair, authorized) {
    if (
      typeof id !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
        id,
      ) ||
      typeof printer !== "string"
    )
      throw fail(400, "Invalid job.");
    validatePages(format, pages);
    const digest = hash(JSON.stringify([format, printer, pages]));
    const existing = state.jobs[id];
    if (existing) {
      if (existing.owner !== pair.id || existing.digest !== digest)
        throw fail(409, "Job ID already reserved.");
      return publicJob(existing);
    }
    if (
      !authorized() ||
      printer !== (format === "sticker" ? pair.sticker : pair.paper)
    )
      throw fail(409, "Printer assignment changed.");
    if (updating) throw fail(503, "Agent is restarting for a verified update.");
    if (active >= 4)
      throw fail(429, "Print queue is full. Try again after it clears.");
    const j = {
      id,
      owner: pair.id,
      digest,
      format,
      printer,
      state: "queued",
      message: "Queued",
      created: now(),
    };
    // Keep a bounded durable journal; never evict unresolved jobs.
    for (const [oldId, old] of Object.entries(state.jobs))
      if (
        ["submitted", "rejected"].includes(old.state) &&
        now() - old.created > 30 * 86400000
      )
        delete state.jobs[oldId];
    if (Object.keys(state.jobs).length >= 100000)
      throw fail(503, "Print journal is full; contact administrator.");
    state.jobs[id] = j;
    try {
      save();
    } catch (e) {
      delete state.jobs[id];
      throw e;
    }
    active++;
    const process = async () => {
      try {
        if (
          !authorized() ||
          printer !== (format === "sticker" ? pair.sticker : pair.paper)
        )
          throw Error("Printer assignment changed before submission.");
        if (!(await backend.printers()).some((p) => p.name === printer))
          throw Error("Assigned printer is unavailable.");
        await backend.print({ format, printer, pages }, () => {
          j.state = "submitting";
          j.message = "Submitting to printer";
          save();
        });
        if (j.state !== "submitting")
          throw Error("Printer backend did not acknowledge submission start.");
        j.state = "submitted";
        j.message = "Accepted by printer spooler; check physical output.";
      } catch (e) {
        j.state = j.state === "submitting" ? "uncertain" : "rejected";
        j.message = String(e.message || "Printing failed").slice(0, 300);
      } finally {
        try {
          save();
        } catch {
          j.state = "uncertain";
          j.message = "Could not persist result; check printer queue.";
        }
        active--;
      }
      return publicJob(j);
    };
    const result = queue.then(process, process);
    queue = result.catch(() => {});
    return result;
  }
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    };
    if (allowed(origin))
      Object.assign(headers, {
        "Access-Control-Allow-Origin": origin,
        Vary: "Origin",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      });
    const json = (status, data) => {
      if (!res.headersSent) {
        res.writeHead(status, {
          ...headers,
          "Content-Type": "application/json",
        });
        res.end(JSON.stringify(data));
      }
    };
    const body = async (limit = 65536) => {
      if (
        !String(req.headers["content-type"] || "").startsWith(
          "application/json",
        )
      )
        throw fail(415, "JSON required.");
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw fail(413, "Request too large.");
        chunks.push(chunk);
      }
      try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        throw fail(400, "Invalid JSON.");
      }
    };
    try {
      if (req.headers.host !== "127.0.0.1:" + server.address().port)
        throw fail(403, "Invalid host.");
      const url = new URL(req.url, local());
      const route = url.pathname;
      if (route === "/setup" && req.method === "GET") {
        res.writeHead(200, {
          ...headers,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
            csrf +
            "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        });
        return res.end(
          fs
            .readFileSync(path.join(__dirname, "setup.html"), "utf8")
            .replaceAll("NONCE_TAG", csrf)
            .replaceAll("VERSION_TAG", VERSION),
        );
      }
      if (route === "/setup" && req.method === "POST") {
        if (origin !== local()) throw fail(403, "Local setup only.");
        const data = await body();
        if (data.csrf !== csrf) throw fail(403, "Invalid setup session.");
        if (data.action === "printers")
          return json(200, { printers: await backend.printers() });
        if (data.action === "sample") {
          const { format, paper, sticker, id } = data;
          if (
            typeof format !== "string" ||
            !Object.hasOwn(MM, format) ||
            typeof paper !== "string" ||
            typeof sticker !== "string" ||
            !paper ||
            !sticker ||
            paper === sticker
          )
            throw fail(400, "Choose a format and two different printers.");
          const installed = await backend.printers();
          if (
            ![paper, sticker].every((name) =>
              installed.some((p) => p.name === name),
            )
          )
            throw fail(400, "Refresh the installed printers.");
          // Local setup can only print bundled fixtures. Never use caller-supplied artwork.
          const names = format === "A5" ? ["A5", "A5-back"] : [format];
          const pages = names.map((name) =>
            fs.readFileSync(
              path.join(__dirname, "samples", name + ".png"),
              "base64",
            ),
          );
          const printer = format === "sticker" ? sticker : paper;
          return json(
            200,
            await enqueue(
              { format, id, pages, printer },
              { id: "local-sample", paper, sticker },
              () => true,
            ),
          );
        }
        if (data.action === "code") {
          code = String(crypto.randomInt(10000000, 100000000));
          expires = now() + 180000;
          attempts = 0;
          return json(200, { code });
        }
        if (data.action === "revoke") {
          if (active)
            throw fail(409, "Wait for active jobs before disconnecting.");
          state.pairs = {};
          code = undefined;
          save();
          return json(200, { message: "All browsers disconnected." });
        }
        throw fail(400, "Unknown action.");
      }
      if (!allowed(origin)) throw fail(403, "ERP origin not allowed.");
      if (req.method === "OPTIONS") return json(204, {});
      if (route === "/v1/pair" && req.method === "POST") {
        const data = await body();
        if (!code || now() >= expires || attempts >= 5)
          throw fail(403, "Generate a new pairing code.");
        attempts++;
        if (typeof data.code !== "string" || data.code !== code)
          throw fail(403, "Incorrect pairing code.");
        code = undefined;
        const token = random();
        const id = random();
        state.pairs[hash(token)] = { id, origin, paper: "", sticker: "" };
        save();
        return json(200, { token });
      }
      const match = /^Bearer ([a-f0-9]{64})$/.exec(
        req.headers.authorization || "",
      );
      const key = match && hash(match[1]);
      const pair = key && state.pairs[key];
      if (!pair || pair.origin !== origin)
        throw fail(401, "Pair this browser with HMD Print Agent.");
      if (route === "/v1/status" && req.method === "GET")
        return json(200, {
          version: VERSION,
          printers: await backend.printers(),
          paper: pair.paper,
          sticker: pair.sticker,
          active,
        });
      if (route === "/v1/settings" && req.method === "PUT") {
        const { paper, sticker } = await body();
        const printers = await backend.printers();
        if (
          typeof paper !== "string" ||
          typeof sticker !== "string" ||
          paper === sticker ||
          !printers.some((p) => p.name === paper) ||
          !printers.some((p) => p.name === sticker)
        )
          throw fail(400, "Choose two different installed printers.");
        pair.paper = paper;
        pair.sticker = sticker;
        save();
        return json(200, { paper, sticker });
      }
      if (route === "/v1/unpair" && req.method === "POST") {
        if (active) throw fail(409, "Wait for active jobs.");
        delete state.pairs[key];
        save();
        return json(200, { message: "Disconnected." });
      }
      const jobRoute = /^\/v1\/jobs\/([a-f0-9-]{36})$/.exec(route);
      if (jobRoute && req.method === "GET") {
        const j = state.jobs[jobRoute[1]];
        if (!j || j.owner !== pair.id) throw fail(404, "Unknown job.");
        return json(200, publicJob(j));
      }
      if (route === "/v1/jobs" && req.method === "POST") {
        const { id, format, printer, pages } = await body(64 * 1024 * 1024);
        return json(
          200,
          await enqueue(
            { id, format, printer, pages },
            pair,
            () => state.pairs[key] === pair,
          ),
        );
      }
      throw fail(404, "Unknown endpoint.");
    } catch (e) {
      json(e.status || 500, {
        message: e.status
          ? e.message
          : "Print agent could not complete the request.",
      });
    }
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 10000;
  server.maxHeadersCount = 32;
  return {
    server,
    isIdle: () => active === 0 && !updating,
    beginUpdate: () => {
      if (active || updating) return false;
      updating = true;
      return true;
    },
    cancelUpdate: () => {
      updating = false;
    },
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address().port));
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
module.exports = { createService, validatePages, MM, ORIGINS, VERSION };
