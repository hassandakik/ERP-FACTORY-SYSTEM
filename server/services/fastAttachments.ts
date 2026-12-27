/**
 * The file behind a temporary WhatsApp link. The provider fetches it minutes
 * after it accepted the message, from whichever server answers.
 */
import { randomBytes } from "node:crypto";
import { deleteTemporaryData, readTemporaryData, saveTemporaryData } from "./temporaryServerData";

interface FastAttachment {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}

const KIND = "whatsapp-attachment";

/** Stores the file and returns the unguessable token of its link. */
export async function storeFastAttachment(file: FastAttachment, lifetimeMs: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const header = Buffer.from(JSON.stringify({ fileName: file.fileName, contentType: file.contentType }), "utf8");
  const headerLength = Buffer.alloc(4);
  headerLength.writeUInt32BE(header.length);
  await saveTemporaryData(KIND, token, Buffer.concat([headerLength, header, file.buffer]), lifetimeMs);
  return token;
}

export async function readFastAttachment(token: string): Promise<FastAttachment | null> {
  const stored = await readTemporaryData(KIND, token);
  if (!stored) return null;
  const start = 4 + stored.readUInt32BE(0);
  const names = JSON.parse(stored.subarray(4, start).toString("utf8")) as Omit<FastAttachment, "buffer">;
  return { ...names, buffer: stored.subarray(start) };
}

export async function deleteFastAttachment(token: string): Promise<void> {
  await deleteTemporaryData(KIND, token);
}
