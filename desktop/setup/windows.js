const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);
const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
const powershell = path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe");
const guid = "ae4038db-ea0a-5ffd-bb11-4e60825d10d2";
const product = "DAKZO ERP + Factory";
const uninstallKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" + guid;
async function read(hive, key, name) {
  try {
    const { stdout } = await exec(path.join(system, "reg.exe"), ["query", hive + "\\" + key, "/v", name, "/reg:64"], {
      windowsHide: true,
    });
    return stdout.split("REG_SZ").pop().trim();
  } catch (error) {
    if (error.code === 1) return "";
    throw error;
  }
}
async function detect(version) {
  const user = path.join(process.env.LOCALAPPDATA, "Programs", "DAKZO");
  const machine = path.join(process.env.ProgramFiles, "DAKZO");
  for (const hive of ["HKCU", "HKLM"]) {
    const folder = await read(hive, "Software\\" + guid, "InstallLocation");
    if (!folder) continue;
    const installed = await read(hive, uninstallKey, "DisplayVersion");
    if (!installed || !path.isAbsolute(folder)) throw Error("Invalid registration");
    return { version, user, machine, folder, installed, scope: hive === "HKCU" ? "user" : "machine" };
  }
  return { version, user, machine, folder: user, scope: "user" };
}
async function verify(file, publisher) {
  const script = `$s=Get-AuthenticodeSignature -LiteralPath $env:DAKZO_FILE
 if ($s.Status -ne 'Valid' -or !$s.TimeStamperCertificate -or
 $s.SignerCertificate.GetNameInfo('SimpleName',$false) -ne $env:DAKZO_PUBLISHER) {exit 1}`;
  await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    env: { ...process.env, DAKZO_FILE: file, DAKZO_PUBLISHER: publisher },
  });
}
function argumentsFor({ scope, folder, shortcut, action }) {
  if (!["machine", "user"].includes(scope) || !path.isAbsolute(folder) || /["\r\n]/.test(folder))
    throw Error("Invalid destination");
  const args = ["/S", scope === "machine" ? "/allusers" : "/currentuser"];
  if (action !== "uninstall") {
    if (shortcut === false) args.push("--no-desktop-shortcut");
    args.push("/D=" + folder);
  }
  return args;
}
async function execute(file, options) {
  const args = argumentsFor(options);
  if (options.scope === "user") return exec(file, args, { windowsVerbatimArguments: true, windowsHide: true });
  const script = `$ErrorActionPreference='Stop'
 $p=Start-Process -FilePath $env:DAKZO_FILE -ArgumentList $env:DAKZO_ARGS -Verb RunAs -Wait -PassThru
 exit $p.ExitCode`;
  return exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    env: { ...process.env, DAKZO_FILE: file, DAKZO_ARGS: args.join(" ") },
  });
}
module.exports = { detect, verify, execute, argumentsFor, product };
