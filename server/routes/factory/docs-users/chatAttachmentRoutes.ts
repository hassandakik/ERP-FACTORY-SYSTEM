/** Uploading and opening the files sent in staff conversations. */
import type { Express, Request, Response } from "express";
import multer from "multer";
import { requireAuth } from "../../../auth";
import { sendHttpError } from "../../../lib/httpHandlers";
import { requireSessionUserId } from "../../../lib/sessionUser";
import { validateRequest } from "../../../lib/validateRequest";
import { rejectActiveContentUploads } from "../../../security/uploadedFileResponse";
import { saveChatAttachment, sendChatAttachment } from "../../../services/chatAttachments";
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
      await sendChatAttachment(res, requireSessionUserId(req), req.params.id);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
