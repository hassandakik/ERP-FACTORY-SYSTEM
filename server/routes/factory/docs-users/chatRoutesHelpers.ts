// Extracted from ./chatRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

export const chatUploadInput = {
  query: emptyQuery,
  // multipart/form-data: the only part is the "file" field, which multer consumes.
  body: emptyBody,
} satisfies RequestSchemas;

export const chatTypingInput = {
  query: emptyQuery,
  body: z.strictObject({
    receiverId: z.string().optional(),
    isTyping: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

// Mirrors insertDirectMessageSchema's input fields; the handler still runs that
// schema for its receiver and message-or-file checks. senderId was accepted and
// overwritten by the session user, so it stays accepted.
export const chatMessageInput = {
  query: emptyQuery,
  body: z.strictObject({
    receiverId: z.string(),
    senderId: z.unknown().optional(),
    message: z.string().optional(),
    fileUrl: z.string().optional(),
    fileName: z.string().optional(),
    fileType: z.string().optional(),
    fileSize: z.number().optional(),
  }),
} satisfies RequestSchemas;

const chatUserParams = z.strictObject({ userId: stringParam });

export const chatMarkReadInput = {
  params: chatUserParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export const chatClearInput = { params: chatUserParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
