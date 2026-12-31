const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);
const powershell = path.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe"
);

// The pin is part of the installed app. Never accept an identity supplied by the update feed.
async function verify(file, fingerprint) {
  if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/i.test(fingerprint))
    throw Error("Missing signing fingerprint");
  const script = `$ErrorActionPreference='Stop'
    $s=Get-AuthenticodeSignature -LiteralPath $env:DAKZO_FILE
    if ($s.Status -ne 'Valid' -or !$s.TimeStamperCertificate) {exit 1}
    $digest=[Security.Cryptography.SHA256]::Create().ComputeHash($s.SignerCertificate.RawData)
    if ([BitConverter]::ToString($digest).Replace('-','') -ne $env:DAKZO_PIN) {exit 1}`;
  await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    env: { ...process.env, DAKZO_FILE: file, DAKZO_PIN: fingerprint },
  });
}

function pinUpdates(updater, fingerprint, check = verify) {
  const checkPublisher = updater.verifyUpdateCodeSignature;
  updater.verifyUpdateCodeSignature = async (publishers, file) => {
    const error = await checkPublisher(publishers, file);
    if (error != null) return error;
    try {
      await check(file, fingerprint);
      return null;
    } catch {
      return "The update does not have a valid timestamped signature from the enrolled DAKZO certificate.";
    }
  };
}
module.exports = { verify, pinUpdates };
