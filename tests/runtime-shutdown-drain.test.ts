/**
 * The lifecycle guard is the single SIGTERM path: an in-flight request must
 * finish before cleanup hooks (which close the DB pool) run, and the process
 * must then exit. Runs a real child process because the guard patches
 * http.Server and installs process-wide signal handlers.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const guardUrl = new URL("../server/runtimeLifecycleGuard.mjs", import.meta.url).href;

function runChild(script: string): Promise<{ code: number | null; lines: string[] }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
      cwd: path.resolve(__dirname, ".."),
      env: { ...process.env, NODE_ENV: "test", SHUTDOWN_GRACE_MS: "5000" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    const kill = setTimeout(() => child.kill("SIGKILL"), 20_000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(kill);
      resolve({ code, lines: out.split("\n").filter(Boolean) });
    });
  });
}

describe("runtime lifecycle shutdown", () => {
  it("drains an in-flight request, then runs cleanup hooks, then exits", async () => {
    const script = `
      import http from "node:http";
      await import(${JSON.stringify(guardUrl)});
      const server = http.createServer((req, res) => {
        console.log("EVENT request-start");
        process.kill(process.pid, "SIGTERM");
        setTimeout(() => { console.log("EVENT request-end"); res.end("ok"); }, 300);
      });
      globalThis.__erpRegisterShutdownHook("pool", async () => { console.log("EVENT pool-closed"); });
      server.listen(0, "127.0.0.1", () => {
        http.get({ port: server.address().port, host: "127.0.0.1", path: "/" }, (res) => {
          res.resume();
          res.on("end", () => console.log("EVENT response-received"));
        });
      });
    `;
    const { code, lines } = await runChild(script);
    const events = lines.filter((line) => line.startsWith("EVENT ")).map((line) => line.slice(6));
    expect(events).toEqual(["request-start", "request-end", "response-received", "pool-closed"]);
    expect(code).toBe(0);
  });

  it("keeps the failure exit code and still exits when a hook throws", async () => {
    const script = `
      await import(${JSON.stringify(guardUrl)});
      globalThis.__erpRegisterShutdownHook("broken", async () => { throw new Error("hook failed"); });
      globalThis.__erpRegisterShutdownHook("pool", async () => { console.log("EVENT pool-closed"); });
      setInterval(() => {}, 1000);
      globalThis.__erpRequestGracefulShutdown("memory-hard-limit", 1, null);
    `;
    const { code, lines } = await runChild(script);
    expect(lines.some((line) => line.includes("shutdown-hook-failed"))).toBe(true);
    expect(lines).toContain("EVENT pool-closed");
    expect(code).toBe(1);
  });
});
