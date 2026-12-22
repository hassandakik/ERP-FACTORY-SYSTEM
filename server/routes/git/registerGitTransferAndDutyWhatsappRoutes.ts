// Extracted from ./gitWhatsappRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import multer from "multer";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { requestedSessionCompanyId } from "../helpers/requestedSessionCompanyId";

export const INVALID_IMAGE_PAYLOAD = "Invalid image payload. Only JPEG and PNG data URLs are accepted.";

const transferWaSettingsInput = {
  // The handler holds the id to the session company (requestedSessionCompanyId).
  params: z.strictObject({ companyId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ groupChatId: z.string().optional() }),
} satisfies RequestSchemas;

const agentDutyWaSettingsInput = {
  query: emptyQuery,
  // Agent name -> WhatsApp group chat id ("" while unassigned).
  body: z.strictObject({ groups: z.record(z.string(), z.string()).optional() }),
} satisfies RequestSchemas;

const sendAgentDutyWhatsappInput = {
  query: emptyQuery,
  // Multipart form fields beside the `image` file (agentCardWaSend.ts), or JSON with imageBase64.
  body: z
    .strictObject({
      imageBase64: z.string().optional(),
      agentName: z.string().optional(),
      fileName: z.string().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

export function registerGitTransferAndDutyWhatsappRoutes(app: Express) {
  const agentDutyImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  // ── Stock Transfer WhatsApp Settings ────────────────────────────────────────

  app.get("/api/git/transfer-wa-settings", requireAuth, async (req: Request, res: Response) => {
    try {
      const { getAllCompanyTransferWaSettings, getWaSettings } = await import("../../services/whatsappService");
      const [allCompanies, main, accessible] = await Promise.all([
        getAllCompanyTransferWaSettings(),
        getWaSettings(),
        getAccessibleCompanyIds(String(req.session.userId ?? "")),
      ]);
      // Only companies the caller may open are listed.
      const companies = allCompanies.filter((company) => accessible.has(Number(company.companyId)));
      res.json({
        companies,
        hasCredentials: !!(main?.instanceId && main?.apiToken),
        waEnabled: main?.enabled ?? false,
      });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.patch(
    "/api/git/transfer-wa-settings/:companyId",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(transferWaSettingsInput),
    async (req: Request, res: Response) => {
      try {
        // Only the session company's group is written; another company's id,
        // or a non-canonical alias of the session company's, reads as missing.
        const companyId = requestedSessionCompanyId(req, req.params.companyId, { required: true });
        if (companyId === null) return res.status(404).json({ message: "Company not found" });
        const { groupChatId = "" } = req.body;
        const { setCompanyTransferWaGroupChatId } = await import("../../services/whatsappService");
        await setCompanyTransferWaGroupChatId(companyId, String(groupChatId));
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── Agent Duty WhatsApp Settings ─────────────────────────────────────────────

  app.get("/api/git/agent-duty-wa-settings", requireAuth, async (_req: Request, res: Response) => {
    try {
      const { getAgentDutyWaCredentials, getWaSettings } = await import("../../services/whatsappService");
      const [settings, main] = await Promise.all([getAgentDutyWaCredentials(), getWaSettings()]);
      res.json({
        groups: settings?.groups ?? {},
        hasCredentials: !!(main?.instanceId && main?.apiToken),
        waEnabled: main?.enabled ?? false,
      });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.patch(
    "/api/git/agent-duty-wa-settings",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(agentDutyWaSettingsInput),
    async (req: Request, res: Response) => {
      try {
        const { groups = {} } = req.body;
        const { updateAgentDutyWaGroups } = await import("../../services/whatsappService");
        await updateAgentDutyWaGroups(groups);
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  app.post(
    "/api/git/send-agent-duty-whatsapp",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    agentDutyImageUpload.single("image"),
    validateRequest(sendAgentDutyWhatsappInput),
    async (req: Request, res: Response) => {
      try {
        const inputCheck = await prepareDutyImageDelivery(req, res);
        if (inputCheck.done) return inputCheck.value;
        const { imageBase64, agentName, fileName, sendWhatsAppFileToChatId, groupChatId } = inputCheck;

        let buffer: Buffer;
        let mimeType: "image/jpeg" | "image/png" = "image/png";

        if (req.file) {
          const uploadedMime = String(req.file.mimetype || "").toLowerCase();
          if (uploadedMime !== "image/jpeg" && uploadedMime !== "image/png") {
            return res.status(400).json({ message: INVALID_IMAGE_PAYLOAD });
          }
          mimeType = uploadedMime;
          buffer = req.file.buffer;
        } else {
          const dataUrl = String(imageBase64);
          const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/);
          if (!match) {
            return res.status(400).json({ message: INVALID_IMAGE_PAYLOAD });
          }
          mimeType = match[1] === "image/png" ? "image/png" : "image/jpeg";
          buffer = Buffer.from(match[2], "base64");
        }

        if (buffer.length === 0) {
          return res.status(400).json({ message: "Image payload is empty." });
        }

        const finalFileName = dutyImageName(agentName, mimeType, fileName, req.file?.originalname);
        const caption = "";
        const result = await sendWhatsAppFileToChatId(groupChatId, buffer, finalFileName, caption, mimeType);
        if (!result.success) return res.status(500).json({ message: result.error || "Failed to send" });
        res.json({ ok: true, message: `Sent to WhatsApp group for ${agentName}.` });
      } catch (err: unknown) {
        logger.error("[AgentDutyWA] send error:", { error: err });
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

function dutyImageName(agentName: string, mimeType: string, fileName: unknown, originalName?: string) {
  const today = new Date().toISOString().substring(0, 10);
  const ext = mimeType === "image/jpeg" ? "jpg" : "png";
  const fallbackName = `AgentDuty_${agentName}_${today}.${ext}`;
  let finalFileName = String(fileName || originalName || fallbackName);
  if (!finalFileName.toLowerCase().match(new RegExp(`\\.(?:${ext}|jpeg)$`))) {
    finalFileName = finalFileName.replace(/\.[^.]+$/, "") + `.${ext}`;
  }
  return finalFileName;
}

function agentDutyGroup(groups: Readonly<Record<string, string>>, agentName: string) {
  return groups[agentName] ?? groups[agentName.toLowerCase()] ?? null;
}

async function prepareDutyImageDelivery(req: Request, res: Response) {
  const { imageBase64, agentName, fileName } = req.body ?? {};
  if ((!req.file && !imageBase64) || !agentName) {
    return { done: true as const, value: res.status(400).json({ message: "imageBase64 and agentName are required." }) };
  }
  const { getAgentDutyWaCredentials, sendWhatsAppFileToChatId } = await import("../../services/whatsappService");
  const settings = await getAgentDutyWaCredentials();
  if (!settings) return { done: true as const, value: res.status(400).json({ message: "WhatsApp not configured." }) };
  const groupChatId = agentDutyGroup(settings.groups, agentName);
  if (!groupChatId) {
    return {
      done: true as const,
      value: res.status(400).json({
        message: `No WhatsApp group configured for agent "${agentName}". Configure it in Settings → Agent Duty WA.`,
      }),
    };
  }
  if (!settings.instanceId || !settings.apiToken) {
    return { done: true as const, value: res.status(400).json({ message: "WhatsApp credentials not configured." }) };
  }
  if (!settings.enabled) {
    return { done: true as const, value: res.status(400).json({ message: "WhatsApp sending is disabled." }) };
  }
  return { done: false as const, imageBase64, agentName, fileName, sendWhatsAppFileToChatId, groupChatId };
}
