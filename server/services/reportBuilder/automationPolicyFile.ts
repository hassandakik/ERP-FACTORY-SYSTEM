import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { readAutomationPolicy, type AutomationPolicy } from "./automationPolicy.ts";

const invalid = (): never => { throw new Error("REPORT_AUTOMATION_POLICY_FILE_INVALID"); };
async function privateText(path: string, limit: number): Promise<string> {
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await fd.stat();
    if (!before.isFile() || (before.mode & 0o077) !== 0 || before.size < 1 || before.size > limit) return invalid();
    if (typeof process.getuid === "function" && before.uid !== process.getuid()) return invalid();
    const buffer = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await fd.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) return invalid();
      offset += bytesRead;
    }
    const after = await fd.stat();
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) return invalid();
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } finally { await fd.close(); }
}
/** Read an operator-provisioned control file, never an uploaded report artifact.
 * Use atomic file replacement and service-UID ownership; no credentials here.
 */
export async function loadAutomationPolicyFile(root: string): Promise<AutomationPolicy> {
  if (!isAbsolute(root) || resolve(root) !== root || root === "/") return invalid();
  const stat = await lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 || await realpath(root) !== root) return invalid();
  if ((await privateText(join(root, ".report-builder-volume"), 128)).trim() !== "report-builder-private-v1") return invalid();
  try {
    return readAutomationPolicy(await privateText(join(root, ".report-builder-automation.json"), 65536));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, owners: [] };
    return invalid();
  }
}
