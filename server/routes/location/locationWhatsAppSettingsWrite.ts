// Extracted from ./locationCrudRoutes.ts (location WhatsApp group verification, settings save and test audit).
import type { Request } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { logAudit } from "../_helpers";
import { fetchGreenApiChats, getPosWaSettings, type GreenChat } from "../../services/whatsappService";
import { getLocationWhatsAppSettingsMap, type LocationWhatsAppSettings } from "./registerLocationDetailRoutes";

type CompanyLocation = NonNullable<Awaited<ReturnType<typeof storage.getLocationById>>>;

export async function resolveVerifiedWhatsAppGroup(chatId: string): Promise<GreenChat> {
  const normalized = chatId.trim();
  if (!normalized.endsWith("@g.us")) {
    throw new Error("A WhatsApp group must be selected");
  }

  const settings = await getPosWaSettings();
  if (!settings?.instanceId || !settings?.apiToken) {
    throw new Error("WhatsApp credentials are not configured");
  }

  const chats = await fetchGreenApiChats(settings.instanceId, settings.apiToken);
  const group = chats.find((chat) => chat.id === normalized && (chat.type === "group" || chat.id.endsWith("@g.us")));
  if (!group) {
    throw new Error("The selected WhatsApp group is no longer available on the connected account");
  }
  return group;
}

/** The route's location, which must exist and belong to the session company, or the refusal. */
export async function loadSessionCompanyLocation(
  req: Request
): Promise<
  { status: 400 | 403 | 404; message: string } | { locationId: number; companyId: number; location: CompanyLocation }
> {
  const locationId = parseInt(req.params.locationId);
  if (isNaN(locationId)) return { status: 400, message: "Invalid location ID" };

  const companyId = req.session.currentCompanyId;
  if (!companyId) return { status: 400, message: "No company selected" };

  const location = await storage.getLocationById(locationId);
  if (!location) return { status: 404, message: "Location not found" };
  if (location.companyId !== companyId) return { status: 403, message: "Access denied" };
  return { locationId, companyId, location };
}

/** The trimmed group chat id from the request body, or null when blank or absent. */
export function requestedWhatsAppChatId(body: { whatsappGroupChatId?: unknown }) {
  return typeof body.whatsappGroupChatId === "string" && body.whatsappGroupChatId.trim()
    ? body.whatsappGroupChatId.trim()
    : null;
}

/** Selection and credential failures are answered as 400s; anything else is a 500. */
export function isWhatsAppSelectionError(message: string) {
  return message.includes("WhatsApp") || message.includes("selected") || message.includes("group");
}

/** The chat a test is sent to: the requested one, else the stored destination, else the location's group. */
export async function whatsAppTestChatId(
  companyId: number,
  locationId: number,
  location: CompanyLocation,
  requestedChatId: string | null
) {
  const stored = (await getLocationWhatsAppSettingsMap(companyId)).get(locationId);
  return requestedChatId ?? stored?.whatsappGroupChatId ?? location.whatsappGroupChatId ?? null;
}

/** Everything one settings save writes and audits. */
export type LocationWhatsAppSettingsSave = {
  session: Request["session"];
  companyId: number;
  locationId: number;
  location: CompanyLocation;
  group: GreenChat | null;
  enabled: boolean;
  oldSettings: LocationWhatsAppSettings | undefined;
  updatedSettings: LocationWhatsAppSettings;
};

/**
 * Phase 21 (B): the settings, the location's group and the audit row
 * commit together (a pooled client transaction with an after-commit,
 * non-fatal audit before).
 */
export async function saveLocationWhatsAppSettings(save: LocationWhatsAppSettingsSave) {
  const { session, companyId, locationId, location, group, enabled, oldSettings, updatedSettings } = save;
  await db.transaction(async (tx) => {
    await tx.execute(sql`
            INSERT INTO location_whatsapp_stock_reports (
              location_id, company_id, whatsapp_group_chat_id, whatsapp_group_name, enabled, updated_at
            )
            VALUES (${locationId}, ${companyId}, ${group?.id ?? null}, ${group?.name ?? null}, ${enabled}, now())
            ON CONFLICT (location_id) DO UPDATE SET
              company_id = EXCLUDED.company_id,
              whatsapp_group_chat_id = EXCLUDED.whatsapp_group_chat_id,
              whatsapp_group_name = EXCLUDED.whatsapp_group_name,
              enabled = EXCLUDED.enabled,
              updated_at = now()
          `);
    // Keep the existing location destination in sync because POS/revision
    // flows already rely on this field for the same location WhatsApp group.
    await tx.execute(sql`
            UPDATE locations
               SET whatsapp_group_chat_id = ${group?.id ?? null}
             WHERE id = ${locationId} AND company_id = ${companyId}
          `);
    await logAudit(
      {
        userId: session.userId!,
        username: session.username || "unknown",
        companyId,
        action: "update_location_whatsapp_stock_reports",
        tableName: "location_whatsapp_stock_reports",
        recordId: locationId,
        recordIdentifier: location.name,
        changes: {
          whatsappGroupChatId: {
            old: oldSettings?.whatsappGroupChatId ?? location.whatsappGroupChatId ?? null,
            new: updatedSettings.whatsappGroupChatId,
          },
          whatsappGroupName: {
            old: oldSettings?.whatsappGroupName ?? null,
            new: updatedSettings.whatsappGroupName,
          },
          enabled: {
            old: oldSettings?.whatsappStockReportsEnabled ?? Boolean(location.whatsappGroupChatId),
            new: enabled,
          },
        },
      },
      tx
    );
  });
}

/** Records a successful test send; a failed audit write is non-fatal. */
export async function auditWhatsAppTestSend(
  session: Request["session"],
  companyId: number,
  locationId: number,
  location: CompanyLocation,
  group: GreenChat
) {
  try {
    await logAudit({
      userId: session.userId!,
      username: session.username || "unknown",
      companyId,
      action: "test_location_whatsapp",
      tableName: "location_whatsapp_stock_reports",
      recordId: locationId,
      recordIdentifier: location.name,
      changes: {
        whatsappGroupChatId: { old: null, new: group.id },
        whatsappGroupName: { old: null, new: group.name },
      },
    });
  } catch {
    /* non-fatal */
  }
}
