// The separate direct download wraps the very same NSIS update.
// Installed clients still receive only the differential NSIS installer.
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { win } = require("../electron-builder.config");
const version = process.env.APP_VERSION;
const source = "dist/DAKZO-Update-" + version + ".exe";
const unsigned = process.env.DAKZO_UNSIGNED === "true";
const fingerprint = unsigned ? undefined : process.env.DAKZO_CERT_SHA256;
if (!unsigned && (!process.env.DAKZO_CERT_SHA1 || !/^[0-9a-f]{64}$/i.test(fingerprint || "")))
  throw Error("Signing identity is required");
const sha256 = createHash("sha256").update(fs.readFileSync(source)).digest("hex");
const files = require("./copyProgress").samples("dist/win-unpacked");
fs.writeFileSync("setup/payload.json", JSON.stringify({ files, version, sha256, fingerprint, unsigned }));
module.exports = {
  appId: "systems.dakzo.setup",
  productName: "DAKZO Setup",
  forceCodeSigning: !unsigned,
  directories: { output: "dist-setup" },
  extraMetadata: { version, main: "setup/launcher.js", name: "dakzo-setup" },
  files: ["setup/*.js", "!setup/builder.js", "setup/payload.json", "package.json"],
  extraResources: [...win.extraResources, { from: source, to: "DAKZO-Update.exe" }],
  win: { target: ["portable"], icon: win.icon, signtoolOptions: win.signtoolOptions },
  portable: { artifactName: "DAKZO-Setup.exe", requestExecutionLevel: "user", unpackDirName: false },
};
