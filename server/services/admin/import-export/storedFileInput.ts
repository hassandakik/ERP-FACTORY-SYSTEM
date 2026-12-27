import { z } from "zod";
import { emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

/** Multipart form fields (strings after multer); the file itself is req.file. */
export const uploadFileInput = {
  query: emptyQuery,
  body: z.strictObject({ description: z.string().optional(), folderId: z.string().optional() }).optional(),
} satisfies RequestSchemas;

export const updateFileInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({
    displayName: z.string().nullable().optional(),
    folderId: z.union([z.number(), z.string()]).nullable().optional(),
  }),
} satisfies RequestSchemas;

/** The folder recorded with an offline attachment capture: only a positive integer id. */
export function capturedFolderId(folderIdNum: number | null): number | null {
  return folderIdNum !== null && Number.isSafeInteger(folderIdNum) && folderIdNum > 0 ? folderIdNum : null;
}
