import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

test("install locked private MCP artifact offline and load every public entry point", async () => {
  const name = "hmd-system-connector";
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const entry = lock.packages["node_modules/" + name];
  const file = lock.packages[""].dependencies[name];
  assert.equal(entry.resolved, file);
  assert.equal(entry.dev, undefined, "the live server needs the package");
  assert.equal(file, "file:vendor/" + name + "-" + entry.version + ".tgz");
  const archive = resolve(file.slice(5));
  assert.equal("sha512-" + createHash("sha512").update(readFileSync(archive)).digest("base64"), entry.integrity);
  const cwd = mkdtempSync(join(tmpdir(), "private-mcp-"));
  try {
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }));
    execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--offline", "--no-fund", archive], { cwd });
    const pkg = JSON.parse(readFileSync(join(cwd, "node_modules", name, "package.json"), "utf8"));
    assert.equal(pkg.version, entry.version);
    assert.equal(pkg.private, true);
    writeFileSync(join(cwd, "load.mjs"), "export const load = name => import(name);");
    const { load } = await import(pathToFileURL(join(cwd, "load.mjs")).href);
    for (const key of Object.keys(pkg.exports)) await load(name + key.slice(1));
    const { foundationStatus } = await load(name);
    assert.equal(foundationStatus.productionEnabled, false);
    assert.equal(foundationStatus.operationalToolCount, 0);
    const { createIsolatedErpMcpIntegration } = await load(name + "/mcp/erp-host");
    assert.throws(
      () => createIsolatedErpMcpIntegration({ environment: "production", productionEnabled: true }),
      /disabled/
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
