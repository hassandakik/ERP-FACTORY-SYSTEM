import { contentDisposition } from "../../lib/contentDisposition";
import type { Response } from "express";
import path from "path";
import fs from "fs";
import { logger } from "../../lib/logger";

export interface StoredWorkerDocument {
  fileData: string | null;
  fileType: string | null;
  originalName: string | null;
}

/**
 * Serves a worker document from its database copy (the disk cache missed, as
 * it does after every redeploy on an ephemeral disk) and re-hydrates the cache
 * so later requests are served from disk.
 */
export function sendWorkerDocumentFromDatabase(res: Response, doc: StoredWorkerDocument, filePath: string) {
  if (!doc.fileData) {
    return res.status(404).json({ message: "File not found" });
  }

  const buf = Buffer.from(doc.fileData, "base64");

  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, buf);
  } catch (cacheErr) {
    logger.error("Failed to re-hydrate worker doc disk cache:", { error: cacheErr });
  }

  res.setHeader("Content-Type", doc.fileType || "application/octet-stream");
  if (doc.originalName) {
    res.setHeader("Content-Disposition", contentDisposition(doc.originalName, "inline"));
  }
  return res.send(buf);
}
