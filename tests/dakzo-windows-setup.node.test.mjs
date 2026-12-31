import { strict as assert } from "node:assert";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import vm from "node:vm";
import config from "../desktop/electron-builder.config.js";
import windows from "../desktop/setup/windows.js";
import progress from "../desktop/setup/copyProgress.js";

test("both installer scopes keep the final NSIS directory argument intact", () => {
  const folder = path.resolve("Example User", "DAKZO");
  assert.deepEqual(windows.argumentsFor({ scope: "user", folder, shortcut: false }), [
    "/S",
    "/currentuser",
    "--no-desktop-shortcut",
    "/D=" + folder,
  ]);
  assert.deepEqual(windows.argumentsFor({ scope: "machine", folder }), ["/S", "/allusers", "/D=" + folder]);
  assert.deepEqual(windows.argumentsFor({ scope: "user", folder, action: "uninstall" }), ["/S", "/currentuser"]);
  assert.throws(() => windows.argumentsFor({ scope: "invalid", folder }));
  assert.throws(() => windows.argumentsFor({ scope: "user", folder: "relative" }));
});

test("direct setup requires an identity and bundles the matching updater with a digest", (t) => {
  const file = new URL("../desktop/setup/builder.js", import.meta.url);
  const source = fs.readFileSync(file, "utf8");
  const require = createRequire(file);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dakzo-build-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const mockFs = {
    readFileSync(name) {
      assert.equal(name, "dist/DAKZO-Update-1.2.3.exe");
      return Buffer.from("installer");
    },
    writeFileSync(name, data) {
      fs.writeFileSync(path.join(folder, path.basename(name)), data);
    },
  };
  const context = {
    process: { env: { APP_VERSION: "1.2.3" } },
    module: {},
    require(name) {
      if (name === "node:fs") return mockFs;
      if (name === "./copyProgress") return { samples: () => [] };
      return require(name);
    },
  };
  assert.throws(() => vm.runInNewContext(source, { ...context }), /identity is required/);
  context.process.env.DAKZO_CERT_SHA256 = "b".repeat(64);
  context.process.env.DAKZO_CERT_SHA1 = "a".repeat(40);
  vm.runInNewContext(source, { ...context });
  assert.equal(context.module.exports.forceCodeSigning, true);
  const ui = config.win.extraResources.find((entry) => entry.to === "windows");
  assert.equal(ui.from, "../client/public/windows");
  assert.ok(context.module.exports.extraResources.includes(ui));
  assert.ok(config.files.includes("setup/window.js"));
  assert.ok(config.files.includes("setup/preload.js"));
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, "payload.json"), "utf8"));
  assert.equal(manifest.fingerprint, context.process.env.DAKZO_CERT_SHA256);
  assert.equal(manifest.version, "1.2.3");
  assert.match(manifest.sha256, /^[a-f0-9]{64}$/);
  assert.equal(config.win.verifyUpdateCodeSignature, true);
  assert.equal(config.nsis.artifactName, "DAKZO-Update-${version}.${ext}");
});
test("progress estimates count large files recursively and ignore small ones", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dakzo-progress-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, "resources"));
  fs.writeFileSync(path.join(folder, "tiny"), "ok");
  fs.writeFileSync(path.join(folder, "resources", "data"), Buffer.alloc(1500000));
  assert.deepEqual(progress.samples(folder), [{ name: path.join("resources", "data"), size: 1500000 }]);
});

test("updater requires the built-in publisher check and the pinned signer", async () => {
  const { pinUpdates, verify } = (await import("../desktop/setup/signature.js")).default;
  const pin = "f".repeat(64);
  await assert.rejects(verify("unused", undefined), /fingerprint/);
  let attempts = 0;
  const updater = { verifyUpdateCodeSignature: async ([name]) => (name === "DAKZO Systems" ? null : "bad publisher") };
  pinUpdates(updater, pin, async (file, expected) => {
    attempts++;
    assert.equal(expected, pin);
    if (file !== "valid.exe") throw Error("untrusted");
  });
  assert.equal(await updater.verifyUpdateCodeSignature(["Wrong"], "valid.exe"), "bad publisher");
  assert.equal(attempts, 0);
  assert.equal(await updater.verifyUpdateCodeSignature(["DAKZO Systems"], "valid.exe"), null);
  assert.match(await updater.verifyUpdateCodeSignature(["DAKZO Systems"], "other-key.exe"), /enrolled/);
  assert.equal(attempts, 2);
  assert.ok(config.files.includes("setup/signature.js"));
});
