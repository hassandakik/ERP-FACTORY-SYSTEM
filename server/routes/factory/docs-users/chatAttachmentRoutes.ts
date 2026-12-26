/** Uploading and opening the files sent in staff conversations. */
import type { Express, Request, Response } from "express";
import multer from "multer";
import { requireAuth } from "../../../auth";
import { contentDisposition } from "../../../lib/contentDisposition";
import { sendHttpError } from "../../../lib/httpHandlers";
import { requireSessionUserId } from "../../../lib/sessionUser";
import { validateRequest } from "../../../lib/validateRequest";
import { rejectActiveContentUploads } from "../../../security/uploadedFileResponse";
import { readChatAttachment, saveChatAttachment } from "../../../services/chatAttachments";
import { chatUploadInput } from "./chatRoutesHelpers";

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: rejectActiveContentUploads,
});

export function registerChatAttachmentRoutes(app: Express) {
  app.post(
    "/api/chat/upload",
    requireAuth,
    chatUpload.single("file"),
    validateRequest(chatUploadInput),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });
        res.json(await saveChatAttachment(requireSessionUserId(req), req.file));
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/chat/attachments/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const file = await readChatAttachment(requireSessionUserId(req), req.params.id);
      if (!file) return res.status(404).json({ message: "File not found" });
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Disposition", contentDisposition(file.fileName, "inline"));
      res.send(file.content);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
