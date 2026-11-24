import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, lstat, realpath, mkdir, link, unlink } from "node:fs/promises";
import { resolve, isAbsolute, dirname, join } from "node:path";
import { REPORT_OUTPUT_LIMITS as L } from "@shared/reportBuilder/generationCommands";
import { artifactDigest, XLSX_CONTENT_TYPE, type ReportPrivateStore } from "./generatedArtifact";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const keyPattern = new RegExp(
  "^reports/([1-9][0-9]*)/(?:templates/(" + UUID + ")|runs/(" + UUID + ")/(" + UUID + "))[.]xlsx$"
);
const MAGIC = Buffer.from("RBA1"),
  OVERHEAD = 32;
export function parsePrivateReportKey(companyId: number, key: string) {
  const match = keyPattern.exec(key);
  if (!match || !Number.isSafeInteger(companyId) || companyId <= 0 || String(companyId) !== match[1])
    throw Error("Invalid private report key");
  return {
    kind: match[2] ? ("template" as const) : ("generated" as const),
    artifactId: match[2] ?? match[4],
    runId: match[3] ?? null,
  };
}
function missing(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}
function seal(bytes: Buffer, key: Buffer, aad: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), data]);
}
function unseal(bytes: Buffer, key: Buffer, aad: string) {
  if (bytes.length <= OVERHEAD || !bytes.subarray(0, 4).equals(MAGIC)) throw Error("Invalid encrypted report");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(4, 16), { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad));
  cipher.setAuthTag(bytes.subarray(16, 32));
  return Buffer.concat([cipher.update(bytes.subarray(32)), cipher.final()]);
}
export interface PrivateArchiveStore extends ReportPrivateStore {
  remove(input: { companyId: number; key: string }): Promise<void>;
  inspect(input: { companyId: number; key: string }): Promise<{ modifiedAt: Date; encryptedBytes: number } | null>;
}
/** Dedicated operator-provisioned persistent mount, not a public/static or temp directory.
 * Only the service UID may write it. Files are encrypted and immutable; no URL exposure.
 * Never create the root automatically (a missing mount must fail, not silently use ephemeral disk).
 */
export async function createPrivateReportStore(config: {
  root: string;
  encryptionKey: Buffer;
}): Promise<PrivateArchiveStore> {
  if (
    !isAbsolute(config.root) ||
    resolve(config.root) !== config.root ||
    config.root === "/" ||
    config.encryptionKey.length !== 32
  )
    throw Error("Invalid private report storage configuration");
  const root = config.root,
    key = Buffer.from(config.encryptionKey);
  const rootStat = await lstat(root);
  if (
    !rootStat.isDirectory() ||
    rootStat.isSymbolicLink() ||
    (rootStat.mode & 0o077) !== 0 ||
    (await realpath(root)) !== root
  )
    throw Error("Private storage root must be an existing private directory");
  // A provisioned marker guards against an accidentally unmounted path.
  const marker = await open(join(root, ".report-builder-volume"), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await marker.stat();
    if (!stat.isFile() || stat.size > 128 || (await marker.readFile("utf8")).trim() !== "report-builder-private-v1")
      throw Error("Private report volume not provisioned");
  } finally {
    await marker.close();
  }
  async function location(companyId: number, storageKey: string, create: boolean) {
    parsePrivateReportKey(companyId, storageKey);
    const currentRoot = await lstat(root);
    if (currentRoot.dev !== rootStat.dev || currentRoot.ino !== rootStat.ino || !currentRoot.isDirectory())
      throw Error("Private report volume changed");
    const parts = storageKey.split("/");
    let parent = root;
    for (const part of parts.slice(0, -1)) {
      parent = join(parent, part);
      if (create) {
        let created = false;
        await mkdir(parent, { mode: 0o700 })
          .then(() => {
            created = true;
          })
          .catch((error) => {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          });
        if (created) await syncDirectory(dirname(parent));
      }
      const stat = await lstat(parent);
      if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
        throw Error("Unsafe private report directory");
    }
    return join(parent, parts[parts.length - 1]);
  }
  async function syncDirectory(path: string) {
    const fd = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      await fd.sync();
    } finally {
      await fd.close();
    }
  }
  return {
    async putNew(input) {
      if (
        input.contentType !== XLSX_CONTENT_TYPE ||
        !Buffer.isBuffer(input.bytes) ||
        !input.bytes.length ||
        input.bytes.length > L.bytes ||
        artifactDigest(input.bytes) !== input.sha256
      )
        throw Error("Invalid private artifact");
      const target = await location(input.companyId, input.key, true);
      const temp = join(dirname(target), ".pending-" + randomUUID());
      const fd = await open(
        temp,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600
      );
      try {
        try {
          await fd.writeFile(seal(input.bytes, key, input.key));
          await fd.sync();
        } finally {
          await fd.close();
        }
        // Link is atomic and fails if target exists, unlike rename overwrite.
        await link(temp, target);
        await syncDirectory(dirname(target));
      } finally {
        await unlink(temp).catch(() => {});
      }
    },
    async get(input) {
      if (!Number.isSafeInteger(input.maxBytes) || input.maxBytes < 1 || input.maxBytes > L.bytes)
        throw Error("Invalid artifact read limit");
      const path = await location(input.companyId, input.key, false);
      const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await fd.stat();
        if (
          !stat.isFile() ||
          (stat.mode & 0o077) !== 0 ||
          stat.size <= OVERHEAD ||
          stat.size > input.maxBytes + OVERHEAD
        )
          throw Error("Private artifact size unavailable");
        const encrypted = Buffer.alloc(stat.size);
        let pos = 0;
        while (pos < encrypted.length) {
          const { bytesRead } = await fd.read(encrypted, pos, encrypted.length - pos, pos);
          if (!bytesRead) throw Error("Private artifact truncated");
          pos += bytesRead;
        }
        if ((await fd.stat()).size !== stat.size) throw Error("Private artifact changed");
        return unseal(encrypted, key, input.key);
      } finally {
        await fd.close();
      }
    },
    async remove(input) {
      try {
        const path = await location(input.companyId, input.key, false);
        const stat = await lstat(path);
        if (!stat.isFile() || stat.isSymbolicLink()) throw Error("Unsafe artifact removal");
        await unlink(path);
        await syncDirectory(dirname(path));
      } catch (error) {
        if (!missing(error)) throw error;
      }
    },
    async inspect(input) {
      try {
        const path = await location(input.companyId, input.key, false);
        const stat = await lstat(path);
        if (!stat.isFile() || stat.isSymbolicLink()) throw Error("Unsafe private artifact");
        return { modifiedAt: stat.mtime, encryptedBytes: stat.size };
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
  };
}
