/**
 * Shared state and helpers for the factoryDocsUsersRoutes routes.
 *
 * Extracted verbatim from the former single-file factoryDocsUsersRoutes.ts.
 */
import path from "path";
import fs from "fs";
import { isUploadedImageFolder, sendUploadedImage } from "../../../services/uploadedImageStore";

// Safe file-serving: normalise the path and reject traversal attempts.
function safeSendFile(res: import("express").Response, folder: string, filename: string) {
  const safeFolder = path.basename(folder);
  const safeFile = path.basename(filename);
  if (!safeFolder || !safeFile || safeFolder !== folder || safeFile !== filename) {
    return res.status(400).json({ message: "Invalid file path" });
  }
  const filePath = path.join(process.cwd(), "uploads", safeFolder, safeFile);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
  res.sendFile(filePath);
}

/** Sends an uploaded picture from the database, or any other upload from the disk. */
export async function sendUploadedFile(
  res: import("express").Response,
  companyId: number,
  folder: string,
  filename: string
) {
  if (isUploadedImageFolder(folder)) return sendUploadedImage(res, companyId, folder, filename);
  return safeSendFile(res, folder, filename);
}
