/**
 * GIT routes - WhatsApp group settings and the send endpoints for transfer, agent-duty and container reports.
 *
 * Registered by ./index.ts in the same order as the original single file;
 * Express resolves first-match, so that order is behaviour.
 */
import { businessToday } from "../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  registerGitTransferAndDutyWhatsappRoutes,
  INVALID_IMAGE_PAYLOAD,
} from "./registerGitTransferAndDutyWhatsappRoutes";

const containersWaSettingsInput = {
  query: emptyQuery,
  body: z.strictObject({
    groupChatId: z.string().optional(),
    scheduleEnabled: z.union([z.boolean(), z.number()]).optional(), // the handler stores Boolean(scheduleEnabled)
    scheduleHour: z.union([z.number(), z.string()]).optional(),
  }),
} satisfies RequestSchemas;

const sendContainersWhatsappInput = {
  query: emptyQuery,
  // {} sends the PDF report; TabTruckLocationModel sends a rendered image instead.
  body: z.strictObject({ imageBase64: z.string().optional(), fileName: z.string().optional() }).optional(),
} satisfies RequestSchemas;

function registerContainersWaSettingsReadRoute(app: Express) {
  // ── Containers WhatsApp Settings ────────────────────────────────────────────

  app.get("/api/git/containers-wa-settings", requireAuth, async (_req: Request, res: Response) => {
    try {
      const { getContainersWaSettings, getWaSettings } = await import("../../services/whatsappService");
      const [settings, main] = await Promise.all([getContainersWaSettings(), getWaSettings()]);
      res.json({
        groupChatId: settings?.groupChatId ?? "",
        scheduleEnabled: settings?.scheduleEnabled ?? false,
        scheduleHour: settings?.scheduleHour ?? 8,
        lastSentAt: settings?.lastSentAt ?? null,
        hasCredentials: !!(main?.instanceId && main?.apiToken),
        waEnabled: main?.enabled ?? false,
      });
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
}

export function registerGitWhatsappRoutes(app: Express) {
  registerGitTransferAndDutyWhatsappRoutes(app);

  registerContainersWaSettingsReadRoute(app);

  app.patch(
    "/api/git/containers-wa-settings",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(containersWaSettingsInput),
    async (req: Request, res: Response) => {
      try {
        const { groupChatId = "", scheduleEnabled = false, scheduleHour = 8 } = req.body;
        const { updateContainersWaSettings } = await import("../../services/whatsappService");
        await updateContainersWaSettings(String(groupChatId), Boolean(scheduleEnabled), Number(scheduleHour));
        res.json({ ok: true });
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  // ── Send containers table to WhatsApp ───────────────────────────────────────

  app.post(
    "/api/git/send-containers-whatsapp",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(sendContainersWhatsappInput),
    async (req: Request, res: Response) => {
      try {
        const { imageBase64, fileName } = req.body ?? {};
        const { getContainersWaSettings, sendWhatsAppFileToChatId } = await import("../../services/whatsappService");
        const settings = await getContainersWaSettings();

        if (!settings?.groupChatId) {
          return res
            .status(400)
            .json({ message: "No WhatsApp group configured. Go to Settings → Containers WhatsApp to configure it." });
        }
        if (!settings.instanceId || !settings.apiToken) {
          return res.status(400).json({ message: "WhatsApp credentials not configured." });
        }
        if (!settings.enabled) {
          return res.status(400).json({ message: "WhatsApp sending is disabled." });
        }

        const today = businessToday();

        const prepareImage = async () => {
          let buffer: Buffer;
          let finalFileName: string;
          let mimeType: string;
          if (imageBase64) {
            const dataUrlStr = String(imageBase64);

            // Require a well-formed data URL with a supported image MIME type.
            const mimeMatch = dataUrlStr.match(/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/);
            if (!mimeMatch) {
              return { value: res.status(400).json({ message: INVALID_IMAGE_PAYLOAD }) };
            }

            const detectedMime = mimeMatch[1].toLowerCase();
            const base64Data = mimeMatch[2];

            if (!base64Data) {
              return { value: res.status(400).json({ message: "Image payload is empty." }) };
            }

            const isJpeg = detectedMime === "image/jpeg" || detectedMime === "image/jpg";
            mimeType = isJpeg ? "image/jpeg" : "image/png";
            const ext = isJpeg ? "jpg" : "png";

            buffer = Buffer.from(base64Data, "base64");

            if (buffer.length === 0) {
              return { value: res.status(400).json({ message: "Decoded image buffer is empty." }) };
            }

            // Server-side size guard: reject decoded images above 2 MB.
            if (buffer.length > 2 * 1024 * 1024) {
              return {
                value: res.status(413).json({
                  message: "WhatsApp image is too large. Maximum allowed decoded image size is 2 MB.",
                }),
              };
            }

            // Use caller-supplied filename if provided, normalised to the correct extension.
            finalFileName = imageFileName(fileName, today, ext);
          } else {
            const { generateContainersPdf } = await import("../../helpers/generateContainersPdf");
            const pdf = await generateContainersPdf();
            buffer = pdf.buffer;
            finalFileName = `Containers_${today}.pdf`;
            mimeType = "application/pdf";
          }
          return { file: { buffer, finalFileName, mimeType } };
        };
        const prepareImageResult = await prepareImage();
        if ("value" in prepareImageResult) return prepareImageResult.value;
        const { buffer, finalFileName, mimeType } = prepareImageResult.file;

        const caption = "";
        const result = await sendWhatsAppFileToChatId(settings.groupChatId, buffer, finalFileName, caption, mimeType);
        if (!result.success) {
          return res.status(500).json({ message: result.error || "Failed to send" });
        }
        res.json({ ok: true, message: "Sent to WhatsApp group." });
      } catch (err: unknown) {
        logger.error("[ContainersWA] send error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}

function imageFileName(fileName: unknown, today: string, ext: string) {
  const name = String(fileName || "").trim() || `Containers_${today}.${ext}`;
  return name.toLowerCase().endsWith(`.${ext}`) ? name : name.replace(/\.[^.]+$/, "") + `.${ext}`;
}
