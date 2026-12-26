import express from "express";
import { expect, it } from "vitest";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mountPrintAgentDownloads } from "./printAgentDownloads";

it("serves only the agent release files and never caches missing installers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hmd-download-"));
  const app = express();
  mountPrintAgentDownloads(app, dir);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No test port");
    const url = "http://127.0.0.1:" + address.port + "/downloads/hmd-print-agent/";
    const name = "HMD-Print-Agent-1.0.0.exe";
    await writeFile(join(dir, "manifest.json"), "{}");
    await writeFile(join(dir, "private.pem"), "fixture");
    const missing = await fetch(url + name);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    await writeFile(join(dir, name), "fixture");
    const exe = await fetch(url + name);
    expect(await exe.text()).toBe("fixture");
    expect(exe.headers.get("content-disposition")).toContain("attachment");
    const manifest = await fetch(url + "manifest.json");
    expect(await manifest.json()).toEqual({});
    expect(manifest.headers.get("cache-control")).toBe("no-store");
    expect((await fetch(url + "private.pem")).status).toBe(404);
    expect((await fetch(url + name, { method: "POST" })).status).toBe(404);
    const burst = await Promise.all(Array.from({ length: 60 }, () => fetch(url + "manifest.json")));
    expect(burst.map((response) => response.status)).toContain(429);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
