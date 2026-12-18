import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { open, lstat, realpath, mkdir, link, unlink, type FileHandle } from "node:fs/promises";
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

/** The verified private root, pinned to the device/inode it had when the store opened. */
interface PrivateVolume {
  root: string;
  rootStat: Stats;
  key: Buffer;
}
type PutInput = Parameters<ReportPrivateStore["putNew"]>[0];
type GetInput = Parameters<ReportPrivateStore["get"]>[0];

const isPrivateDirectory = (stat: Stats) => stat.isDirectory() && !stat.isSymbolicLink() && (stat.mode & 0o077) === 0;

function assertStoreConfig(config: { root: string; encryptionKey: Buffer }): void {
  if (
    !isAbsolute(config.root) ||
    resolve(config.root) !== config.root ||
    config.root === "/" ||
    config.encryptionKey.length !== 32
  )
    throw Error("Invalid private report storage configuration");
}

// A provisioned marker guards against an accidentally unmounted path.
async function assertVolumeMarker(root: string): Promise<void> {
  const marker = await open(join(root, ".report-builder-volume"), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await marker.stat();
    if (!stat.isFile() || stat.size > 128 || (await marker.readFile("utf8")).trim() !== "report-builder-private-v1")
      throw Error("Private report volume not provisioned");
  } finally {
    await marker.close();
  }
}

async function syncDirectory(path: string) {
  const fd = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    await fd.sync();
  } finally {
    await fd.close();
  }
}

async function createPrivateDirectory(path: string): Promise<void> {
  let created = false;
  await mkdir(path, { mode: 0o700 })
    .then(() => {
      created = true;
    })
    .catch((error) => {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    });
  if (created) await syncDirectory(dirname(path));
}

async function resolveLocation(volume: PrivateVolume, companyId: number, storageKey: string, create: boolean) {
  parsePrivateReportKey(companyId, storageKey);
  const currentRoot = await lstat(volume.root);
  if (currentRoot.dev !== volume.rootStat.dev || currentRoot.ino !== volume.rootStat.ino || !currentRoot.isDirectory())
    throw Error("Private report volume changed");
  const parts = storageKey.split("/");
  let parent = volume.root;
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    if (create) await createPrivateDirectory(parent);
    if (!isPrivateDirectory(await lstat(parent))) throw Error("Unsafe private report directory");
  }
  return join(parent, parts[parts.length - 1]);
}

function assertPutInput(input: PutInput): void {
  if (
    input.contentType !== XLSX_CONTENT_TYPE ||
    !Buffer.isBuffer(input.bytes) ||
    !input.bytes.length ||
    input.bytes.length > L.bytes ||
    artifactDigest(input.bytes) !== input.sha256
  )
    throw Error("Invalid private artifact");
}

async function writeSealedAndClose(fd: FileHandle, volume: PrivateVolume, input: PutInput): Promise<void> {
  try {
    await fd.writeFile(seal(input.bytes, volume.key, input.key));
    await fd.sync();
  } finally {
    await fd.close();
  }
}

async function putNewArtifact(volume: PrivateVolume, input: PutInput): Promise<void> {
  assertPutInput(input);
  const target = await resolveLocation(volume, input.companyId, input.key, true);
  const temp = join(dirname(target), ".pending-" + randomUUID());
  const fd = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    await writeSealedAndClose(fd, volume, input);
    // Link is atomic and fails if target exists, unlike rename overwrite.
    await link(temp, target);
    await syncDirectory(dirname(target));
  } finally {
    await unlink(temp).catch(() => {
      // Removing the temp name is cleanup only; a linked target is already durable and a write error propagates.
    });
  }
}

/** Reads exactly `size` bytes; a short read or a size change means the file is not trustworthy. */
async function readExactly(fd: FileHandle, size: number): Promise<Buffer> {
  const encrypted = Buffer.alloc(size);
  let pos = 0;
  while (pos < encrypted.length) {
    const { bytesRead } = await fd.read(encrypted, pos, encrypted.length - pos, pos);
    if (!bytesRead) throw Error("Private artifact truncated");
    pos += bytesRead;
  }
  if ((await fd.stat()).size !== size) throw Error("Private artifact changed");
  return encrypted;
}

function assertReadableSize(stat: Stats, maxBytes: number): void {
  if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size <= OVERHEAD || stat.size > maxBytes + OVERHEAD)
    throw Error("Private artifact size unavailable");
}

async function getArtifact(volume: PrivateVolume, input: GetInput): Promise<Buffer> {
  if (!Number.isSafeInteger(input.maxBytes) || input.maxBytes < 1 || input.maxBytes > L.bytes)
    throw Error("Invalid artifact read limit");
  const path = await resolveLocation(volume, input.companyId, input.key, false);
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await fd.stat();
    assertReadableSize(stat, input.maxBytes);
    return unseal(await readExactly(fd, stat.size), volume.key, input.key);
  } finally {
    await fd.close();
  }
}

/** Resolves a stored file and refuses anything that is not a regular, non-symlinked file. */
async function lstatStoredFile(volume: PrivateVolume, input: { companyId: number; key: string }, message: string) {
  const path = await resolveLocation(volume, input.companyId, input.key, false);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error(message);
  return { path, stat };
}

/** Dedicated operator-provisioned persistent mount, not a public/static or temp directory.
 * Only the service UID may write it. Files are encrypted and immutable; no URL exposure.
 * Never create the root automatically (a missing mount must fail, not silently use ephemeral disk).
 */
export async function createPrivateReportStore(config: {
  root: string;
  encryptionKey: Buffer;
}): Promise<PrivateArchiveStore> {
  assertStoreConfig(config);
  const root = config.root,
    key = Buffer.from(config.encryptionKey);
  const rootStat = await lstat(root);
  if (!isPrivateDirectory(rootStat) || (await realpath(root)) !== root)
    throw Error("Private storage root must be an existing private directory");
  await assertVolumeMarker(root);
  const volume: PrivateVolume = { root, rootStat, key };
  return {
    putNew: (input) => putNewArtifact(volume, input),
    get: (input) => getArtifact(volume, input),
    async remove(input) {
      try {
        const { path } = await lstatStoredFile(volume, input, "Unsafe artifact removal");
        await unlink(path);
        await syncDirectory(dirname(path));
      } catch (error) {
        if (!missing(error)) throw error;
      }
    },
    async inspect(input) {
      try {
        const { stat } = await lstatStoredFile(volume, input, "Unsafe private artifact");
        return { modifiedAt: stat.mtime, encryptedBytes: stat.size };
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
  };
}
