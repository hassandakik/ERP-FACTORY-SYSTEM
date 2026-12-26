/**
 * Pictures people upload: worker photos, bale photos, product images and
 * customer logos. The bytes live in the database, because the server's disk is
 * emptied by every deploy and is not shared between two running servers.
 *
 * Pictures saved before migration 0120 may still be on a disk that is kept (a
 * factory LAN server), so reading and deleting also look there.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Response } from "express";
import { and, eq } from "drizzle-orm";
import multer from "multer";
import { uploadedImages } from "@shared/schema";
import { db, type DbTransaction } from "../db";
import { rejectActiveContentUploads, storedUploadExtension } from "../security/uploadedFileResponse";

const FOLDERS = ["workers", "bale-photos", "product-images", "customer-logos"] as const;
export type UploadedImageFolder = (typeof FOLDERS)[number];

export function isUploadedImageFolder(folder: string): folder is UploadedImageFolder {
  return FOLDERS.some((known) => known === folder);
}

/** Multer for one picture, held in memory until saveUploadedImage stores it. */
export function imageUpload(maxBytes: number, fileFilter: multer.Options["fileFilter"] = rejectActiveContentUploads) {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1 }, fileFilter });
}

/** Stores the picture and returns its generated file name. Use the transaction that writes the row pointing to it. */
export async function saveUploadedImage(
  tx: DbTransaction,
  companyId: number,
  folder: UploadedImageFolder,
  file: Express.Multer.File
): Promise<string> {
  const fileName = `${Date.now()}-${randomUUID()}${storedUploadExtension(file.originalname)}`;
  await tx.insert(uploadedImages).values({
    companyId,
    storageKey: `${folder}/${fileName}`,
    mimeType: file.mimetype,
    content: file.buffer,
  });
  return fileName;
}

export async function deleteUploadedImage(
  tx: DbTransaction,
  companyId: number,
  folder: UploadedImageFolder,
  fileName: string
): Promise<void> {
  await tx.delete(uploadedImages).where(ownImage(companyId, folder, fileName));
  const legacyPath = legacyDiskPath(folder, fileName);
  if (legacyPath) fs.rmSync(legacyPath, { force: true });
}

/** Sends a picture of this company, or answers 404. */
export async function sendUploadedImage(
  res: Response,
  companyId: number,
  folder: UploadedImageFolder,
  fileName: string
) {
  const [image] = await db
    .select({ mimeType: uploadedImages.mimeType, content: uploadedImages.content })
    .from(uploadedImages)
    .where(ownImage(companyId, folder, fileName))
    .limit(1);
  if (image) return res.setHeader("Content-Type", image.mimeType).send(image.content);
  const legacyPath = legacyDiskPath(folder, fileName);
  if (legacyPath) return res.type(path.extname(legacyPath)).send(await fs.promises.readFile(legacyPath));
  return res.status(404).json({ message: "File not found" });
}

function ownImage(companyId: number, folder: UploadedImageFolder, fileName: string) {
  return and(eq(uploadedImages.companyId, companyId), eq(uploadedImages.storageKey, `${folder}/${fileName}`));
}

/**
 * The path of a picture still on disk, else null. The name is taken from the
 * folder's own listing, never from the request, so it cannot lead elsewhere.
 */
function legacyDiskPath(folder: UploadedImageFolder, fileName: string): string | null {
  const directory = path.join(process.cwd(), "uploads", folder);
  if (!fs.existsSync(directory)) return null;
  const listed = fs
    .readdirSync(directory, { withFileTypes: true })
    .find((entry) => entry.isFile() && !entry.name.startsWith(".") && entry.name === fileName);
  return listed ? path.join(directory, listed.name) : null;
}
