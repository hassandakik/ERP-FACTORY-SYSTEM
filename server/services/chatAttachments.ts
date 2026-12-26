/**
 * Files sent in staff conversations. Only the uploader and the two people of a
 * message that carries the file can open it, and a message can only carry a
 * file its sender uploaded, so nobody can gain access by sending an address.
 */
import type { Response } from "express";
import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { chatAttachments, directMessages } from "@shared/schema";
import { db, type DbTransaction } from "../db";
import { contentDisposition } from "../lib/contentDisposition";
import { applyUploadedFileResponseSafety } from "../security/uploadedFileResponse";
import { notClearedBy } from "./directMessageVisibility";

const ADDRESS = "/api/chat/attachments/";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const attachmentAddress = sql`${ADDRESS}::text || ${chatAttachments.id}::text`;
const inNoMessage = sql`NOT EXISTS (SELECT 1 FROM ${directMessages} WHERE ${directMessages.fileUrl} = ${attachmentAddress})`;

function attachmentId(fileUrl: string): string | null {
  const id = fileUrl.startsWith(ADDRESS) ? fileUrl.slice(ADDRESS.length) : "";
  return UUID.test(id) ? id : null;
}

export async function saveChatAttachment(userId: string, file: Express.Multer.File) {
  return db.transaction(async (tx) => {
    // Files this person uploaded but never sent are not kept.
    await tx
      .delete(chatAttachments)
      .where(
        and(
          eq(chatAttachments.uploadedBy, userId),
          lt(chatAttachments.uploadedAt, sql`now() - interval '1 day'`),
          inNoMessage
        )
      );
    const [saved] = await tx
      .insert(chatAttachments)
      .values({ uploadedBy: userId, fileName: file.originalname, mimeType: file.mimetype, content: file.buffer })
      .returning({ id: chatAttachments.id });
    return {
      fileUrl: `${ADDRESS}${saved.id}`,
      fileName: file.originalname,
      fileType: file.mimetype,
      fileSize: file.size,
    };
  });
}

/** The message columns of a file this person uploaded, or null when the address is not one of theirs. */
export async function ownAttachmentForMessage(userId: string, fileUrl: string) {
  const id = attachmentId(fileUrl);
  if (!id) return null;
  const [file] = await db
    .select({
      fileName: chatAttachments.fileName,
      fileType: chatAttachments.mimeType,
      fileSize: sql<number>`octet_length(${chatAttachments.content})`,
    })
    .from(chatAttachments)
    .where(and(eq(chatAttachments.id, id), eq(chatAttachments.uploadedBy, userId)));
  return file ? { fileUrl, ...file } : null;
}

/**
 * Sends the file when this person may open it, else 404. Only pictures and PDF
 * keep their type; anything else is a plain download, so no file a colleague
 * sends can run as a page or script.
 */
export async function sendChatAttachment(res: Response, userId: string, id: string) {
  const file = await readChatAttachment(userId, id);
  if (!file) return res.status(404).json({ message: "File not found" });
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", contentDisposition(file.fileName, "inline"));
  applyUploadedFileResponseSafety(res);
  res.setHeader("Content-Length", file.content.length);
  return res.end(file.content);
}

async function readChatAttachment(userId: string, id: string) {
  if (!UUID.test(id)) return undefined;
  const [file] = await db
    .select({
      fileName: chatAttachments.fileName,
      mimeType: chatAttachments.mimeType,
      content: chatAttachments.content,
    })
    .from(chatAttachments)
    .where(
      and(
        eq(chatAttachments.id, id),
        or(
          eq(chatAttachments.uploadedBy, userId),
          sql`EXISTS (SELECT 1 FROM ${directMessages} WHERE ${and(
            eq(directMessages.fileUrl, `${ADDRESS}${id}`),
            or(eq(directMessages.senderId, userId), eq(directMessages.receiverId, userId)),
            notClearedBy(userId)
          )})`
        )
      )
    );
  return file;
}

/** Deletes the files of messages that were just deleted, unless another message still carries them. */
export async function deleteAttachmentsOf(tx: DbTransaction, fileUrls: Array<string | null>): Promise<void> {
  const ids = fileUrls.flatMap((fileUrl) => (fileUrl && attachmentId(fileUrl)) || []);
  if (ids.length) await tx.delete(chatAttachments).where(and(inArray(chatAttachments.id, ids), inNoMessage));
}
