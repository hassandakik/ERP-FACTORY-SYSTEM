/**
 * The office main PC in the desktop app: other PCs reach its copy over the
 * office network, only with its pairing code, and nobody else can pose as it.
 */
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const offline = path.resolve("desktop/offline");
const { createOfficeCertificate, normalizeCode, pairingCode } = require(path.join(offline, "officeCertificate.js"));
const { createOfficeClient, parseAddress } = require(path.join(offline, "officeClient.js"));
const { isOfficeAddress, startOfficeShare } = require(path.join(offline, "officeShare.js"));
const { createOfficeMode } = require(path.join(offline, "officeMode.js"));
const { offlineItems } = require(path.join(offline, "menu.js"));
const { parseSettings } = require(path.join(offline, "settings.js"));

const certificate = createOfficeCertificate();
const code = pairingCode(certificate.cert);
let erp: http.Server;
let share: { port: number; close: () => Promise<void> };
const seen: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  erp = http.createServer((req, res) => {
    seen.push(req.headers);
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      res.setHeader("set-cookie", ["a=1; Path=/", "b=2; Path=/"]);
      res.end(`${req.method} ${req.url} ${body}`);
    });
  });
  erp.on("upgrade", (_req, socket) => {
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
    socket.on("data", (data) => socket.write(`echo ${String(data)}`));
  });
  await new Promise<void>((done) => erp.listen(0, "127.0.0.1", done));
  const { port } = erp.address() as net.AddressInfo;
  share = await startOfficeShare({
    ...certificate,
    port: 0,
    host: "127.0.0.1",
    serverPort: port,
    addresses: () => ["OFFICE-PC", "192.168.1.20"],
  });
});

afterAll(async () => {
  await share?.close();
  erp?.close();
});

function call(options: https.RequestOptions, body = ""): Promise<{ text: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { host: "127.0.0.1", port: share.port, rejectUnauthorized: false, agent: false, ...options },
      (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ text, headers: res.headers }));
      }
    );
    req.on("error", reject);
    req.end(body);
  });
}

describe("the office main PC's door", () => {
  it("answers only addresses of an office network", () => {
    for (const address of ["192.168.1.7", "10.1.2.3", "172.20.0.4", "::ffff:192.168.1.7", "127.0.0.1", "fe80::1%eth0"])
      expect(isOfficeAddress(address), address).toBe(true);
    for (const address of ["8.8.8.8", "172.32.0.1", "2001:4860::1", "", undefined, "office"])
      expect(isOfficeAddress(address), String(address)).toBe(false);
  });

  it("passes requests, cookies and the caller's own address on to the ERP, never a claimed one", async () => {
    const answer = await call(
      { method: "POST", path: "/api/x?y=1", headers: { "x-forwarded-for": "1.2.3.4", "x-forwarded-proto": "http" } },
      "hello"
    );
    expect(answer.text).toBe("POST /api/x?y=1 hello");
    expect(answer.headers["set-cookie"]).toEqual(["a=1; Path=/", "b=2; Path=/"]);
    expect(seen.at(-1)).toMatchObject({ "x-forwarded-for": "127.0.0.1", "x-forwarded-proto": "https" });
  });

  it("carries live updates both ways", async () => {
    const reply = await new Promise<string>((resolve, reject) => {
      const req = https.request({
        host: "127.0.0.1",
        port: share.port,
        rejectUnauthorized: false,
        agent: false,
        headers: { connection: "Upgrade", upgrade: "websocket" },
      });
      req.on("upgrade", (_res, socket) => {
        socket.once("data", (data) => {
          resolve(String(data));
          socket.destroy();
        });
        socket.write("ping");
      });
      req.on("error", reject);
      req.end();
    });
    expect(reply).toBe("echo ping");
  });
});

describe("pairing another PC", () => {
  it("reads addresses and codes as people type them", () => {
    expect(parseAddress(" https://Office-PC:5180/ ")).toEqual({ host: "office-pc", port: 5180 });
    expect(parseAddress("192.168.1.20")).toEqual({ host: "192.168.1.20", port: 5180 });
    for (const text of ["", "office pc", "a:99999", "http://x"]) expect(parseAddress(text)).toBeNull();
    expect(normalizeCode(code.toLowerCase().replace(/-/g, " "))).toBe(code);
    expect(normalizeCode("ABC")).toBeNull();
  });

  it("pairs only with the PC the code names, and keeps finding it at its other addresses", async () => {
    let kept: { hosts: string[]; port: number; code: string } | null = null;
    const client = createOfficeClient({ save: (value: typeof kept) => (kept = value) });
    const address = `127.0.0.1:${share.port}`;
    expect(await client.pair(address, pairingCode(createOfficeCertificate().cert))).toBe("unreachable");
    expect(client.enabled()).toBe(false);
    expect(await client.pair(address, code)).toBe("ok");
    expect(kept).toEqual({ hosts: ["127.0.0.1", "office-pc", "192.168.1.20"], port: share.port, code });
    expect(client.url()).toBe(`https://127.0.0.1:${share.port}`);
    expect(client.isOfficeUrl(`https://127.0.0.1:${share.port}/sales`)).toBe(true);
    expect(client.isOfficeUrl(`https://127.0.0.1.evil.example:${share.port}/`)).toBe(false);

    const restarted = createOfficeClient({ saved: { hosts: ["127.0.0.2", "127.0.0.1"], port: share.port, code } });
    expect(restarted.ready()).toBe(false);
    expect(await restarted.refresh()).toBe(true);
    expect(restarted.url()).toBe(`https://127.0.0.1:${share.port}`);
  });

  it("refuses a PC that shows the main PC's certificate without holding its key", async () => {
    const other = createOfficeCertificate();
    const tls = https.createServer(other, (_req, res) => res.end('{"officeMainPc":true}'));
    const impostor = net.createServer((socket) => {
      socket.on("error", () => undefined);
      socket.once("data", (first) => {
        socket.pause();
        if (first[0] !== 0x16) return socket.end(certificate.cert);
        socket.unshift(first);
        return tls.emit("connection", socket);
      });
    });
    await new Promise<void>((done) => impostor.listen(0, "127.0.0.1", done));
    const { port } = impostor.address() as net.AddressInfo;
    expect(await createOfficeClient().pair(`127.0.0.1:${port}`, code)).toBe("unreachable");
    impostor.close();
  });

  it("trusts the main PC's own certificate for its own addresses only", () => {
    const client = createOfficeClient({ saved: { hosts: ["office-pc"], port: 5180, code } });
    expect(client.trusts("office-pc", certificate.cert)).toBe(true);
    expect(client.trusts("office-pc", createOfficeCertificate().cert)).toBe(false);
    expect(client.trusts("www.example.com", certificate.cert)).toBe(false);
    expect(client.trusts("office-pc", "not a certificate")).toBe(false);
  });

  it("stops finding a main PC that no longer shares", async () => {
    const own = createOfficeCertificate();
    const closing = await startOfficeShare({ ...own, port: 0, host: "127.0.0.1", serverPort: 1, addresses: () => [] });
    const client = createOfficeClient();
    expect(await client.pair(`127.0.0.1:${closing.port}`, pairingCode(own.cert))).toBe("ok");
    await closing.close();
    expect(await client.refresh()).toBe(false);
    expect(client.ready()).toBe(false);
  });
});

describe("the app's office settings", () => {
  function mode(settings: Record<string, unknown>) {
    const secrets = new Map<string, string>();
    const saved: Record<string, unknown> = {};
    const localMode = {
      available: true,
      enabled: true,
      entries: true,
      share: false,
      sharePort: 0,
      serverPort: 1,
      officePc: null,
      localUrl: "http://127.0.0.1:5179",
      ready: () => true,
      isLocalUrl: (url: string) => url.startsWith("http://127.0.0.1:5179"),
      saveSettings: (value: object) => Object.assign(saved, value),
      keepSecret: (name: string, make: () => string) => secrets.get(name) ?? secrets.set(name, make()).get(name),
      ...settings,
    };
    return { office: createOfficeMode({ localMode }), localMode, saved };
  }
  /** What the menu offers in "Office and offline". */
  const labels = (office: unknown, localMode: object) =>
    offlineItems({ localMode: { status: () => null, ...localMode }, office }).flatMap(
      ({ submenu = [] }: { submenu?: { label?: string }[] }) => submenu.map((item) => item.label)
    );

  it("shares when switched on, with one certificate kept for good", async () => {
    const { office, localMode, saved } = mode({});
    expect(labels(office, localMode)).toContain("Use the office main PC…");
    await office.setSharing(true);
    expect(saved).toEqual({ share: true });
    const first = office.shareInfo();
    expect(first).toMatchObject({ on: true, problem: null });
    expect(labels(office, localMode)).not.toContain("Use the office main PC…");
    await office.setSharing(false);
    expect(office.shareInfo()).toMatchObject({ on: false, code: first.code });
  });

  it("opens the office's copy first, and this PC's own when the main PC is off", async () => {
    const paired = { hosts: ["127.0.0.1"], port: share.port, code };
    const { office } = mode({ officePc: paired });
    expect(office.copy.url()).toBe("http://127.0.0.1:5179");
    await office.copy.refresh();
    expect(office.copy.url()).toBe(`https://127.0.0.1:${share.port}`);
    const alone = mode({ officePc: paired, enabled: false, ready: () => false });
    expect(alone.office.copy.enabled()).toBe(true);
    expect(alone.office.copy.ready()).toBe(false);
  });

  it("reads its settings, and never shares a copy that is off", () => {
    const officePc = { hosts: ["office-pc"], port: 5180, code };
    expect(parseSettings(JSON.stringify({ enabled: true, share: true, officePc }))).toMatchObject({
      share: true,
      sharePort: 5180,
      officePc,
    });
    expect(parseSettings('{"share":true,"officePc":{"hosts":[]}}')).toMatchObject({ share: false, officePc: null });
  });
});
