import fs from "fs";
import { logger } from "../lib/logger";
import os from "os";
import path from "path";
import { type ExportCompany, streamFullExportZip, type StreamExportZipResult } from "./buildFullExportZip";

const EXPORT_FILE_PREFIX = "erp-export-";
const DEFAULT_STALE_ARCHIVE_AGE_MS = 60 * 60 * 1000;

export interface TemporaryExportArchiveResult extends StreamExportZipResult {
  filePath: string;
}

function safeJobId(jobId: string): string {
  return jobId.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getStaleArchiveAgeMs(): number {
  const configured = Number(process.env.EXPORT_TEMP_FILE_MAX_AGE_MS);
  return Number.isFinite(configured) && configured >= 60_000 ? configured : DEFAULT_STALE_ARCHIVE_AGE_MS;
}

export async function cleanupStaleTemporaryExportArchives(
  nowMs = Date.now(),
  maxAgeMs = getStaleArchiveAgeMs()
): Promise<number> {
  const tempDir = os.tmpdir();
  let removed = 0;

  try {
    const entries = await fs.promises.readdir(tempDir, { withFileTypes: true });
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.isFile() || !entry.name.startsWith(EXPORT_FILE_PREFIX) || !entry.name.endsWith(".zip")) return;

        const filePath = path.join(tempDir, entry.name);
        try {
          const stat = await fs.promises.stat(filePath);
          if (nowMs - stat.mtimeMs < maxAgeMs) return;
          await fs.promises.rm(filePath, { force: true });
          removed += 1;
        } catch (error: unknown) {
          if ((error as { code?: string }).code !== "ENOENT") {
            logger.warn(`[ExportArchive] Failed to inspect or remove stale file ${filePath}:`, { error: error });
          }
        }
      })
    );
  } catch (error) {
    logger.warn("[ExportArchive] Startup stale-file cleanup failed:", { error: error });
  }

  if (removed > 0) {
    logger.info(`[ExportArchive] Removed ${removed} stale temporary archive(s).`);
  }
  return removed;
}

// Best-effort startup cleanup for archives left behind by a crash or hard restart.
// This promise is intentionally not awaited during module loading.
void cleanupStaleTemporaryExportArchives();

/** Waits until the file is closed: one still being opened would otherwise appear after it was removed. */
async function closeOutput(output: fs.WriteStream): Promise<void> {
  if (output.closed) return;
  await new Promise<void>((resolve) => {
    output.once("error", () => undefined);
    output.once("close", resolve);
    output.destroy();
  });
}

export async function createTemporaryExportArchive(
  jobId: string,
  companies: readonly ExportCompany[],
  fromDate?: string,
  toDate?: string,
  onProgress?: (msg: string, level?: "info" | "success" | "warning" | "error") => void
): Promise<TemporaryExportArchiveResult> {
  const filePath = path.join(os.tmpdir(), `${EXPORT_FILE_PREFIX}${safeJobId(jobId)}-${Date.now()}.zip`);
  const output = fs.createWriteStream(filePath, { flags: "wx" });

  try {
    const result = await streamFullExportZip(output, companies, fromDate, toDate, onProgress);
    if (!output.closed) {
      await new Promise<void>((resolve, reject) => {
        output.once("close", resolve);
        output.once("error", reject);
      });
    }

    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size <= 0) {
      throw new Error("Export archive was not written correctly");
    }

    return { ...result, bytesWritten: stat.size, filePath };
  } catch (error) {
    await closeOutput(output);
    await fs.promises.rm(filePath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function releaseTemporaryExportArchive(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await fs.promises.rm(filePath, { force: true });
  } catch (error: unknown) {
    if ((error as { code?: string }).code !== "ENOENT") {
      logger.warn(`[ExportArchive] Failed to release temporary archive ${filePath}:`, { error: error });
    }
  }
}

/** The archive's bytes; the file is removed whether or not it could be read. */
export async function takeTemporaryExportArchive(filePath: string): Promise<Buffer> {
  try {
    return await fs.promises.readFile(filePath);
  } finally {
    await releaseTemporaryExportArchive(filePath);
  }
}
