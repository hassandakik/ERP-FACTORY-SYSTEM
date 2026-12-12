// Location WhatsApp stock-report destination: group verification, the settings save and the
// test send. Moved from server/routes/location/locationCrudRoutes.ts and
// locationWhatsAppSettingsWrite.ts; the routes now only parse the request and answer.
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { writeAuditEvent } from "../audit";
import { fetchGreenApiChats, getPosWaSettings, sendWhatsAppTextToChatIdPos, type GreenChat } from "../whatsappService";
import { LocationServiceError, type LocationActor } from "./locationServiceError";
import {
  getLocationWhatsAppSettingsMap,
  withLocationWhatsAppSettings,
  type LocationWhatsAppSettings,
} from "./locationWhatsAppSettingsStore";

type CompanyLocation = NonNullable<Awaited<ReturnType<typeof storage.getLocationById>>>;

/**
 * The group from the connected Green API account. A chat that is not a group, missing
 * credentials or a group that is gone are refused through `refuse` (a plain Error by default);
 * a Green API failure is thrown as is.
 */
export async function resolveVerifiedWhatsAppGroup(
  chatId: string,
  refuse: (message: string) => Error = (message) => new Error(message)
): Promise<GreenChat> {
  const normalized = chatId.trim();
  if (!normalized.endsWith("@g.us")) {
    throw refuse("A WhatsApp group must be selected");
  }

  const settings = await getPosWaSettings();
  if (!settings?.instanceId || !settings?.apiToken) {
    throw refuse("WhatsApp credentials are not configured");
  }

  const chats = await fetchGreenApiChats(settings.instanceId, settings.apiToken);
  const group = chats.find((chat) => chat.id === normalized && (chat.type === "group" || chat.id.endsWith("@g.us")));
  if (!group) {
    throw refuse("The selected WhatsApp group is no longer available on the connected account");
  }
  return group;
}

/** Selection and credential failures are answered as 400s; anything else is a 500. */
export function isWhatsAppSelectionError(message: string) {
  return message.includes("WhatsApp") || message.includes("selected") || message.includes("group");
}

/** The trimmed group chat id from the request body, or null when blank or absent. */
export function requestedWhatsAppChatId(body: { whatsappGroupChatId?: unknown }) {
  return typeof body.whatsappGroupChatId === "string" && body.whatsappGroupChatId.trim()
    ? body.whatsappGroupChatId.trim()
    : null;
}

interface LocationScopeInput {
  companyId: number | undefined;
  locationIdParam: string;
}

/** The location, which must exist and belong to the session company. */
async function loadCompanyLocation({ companyId, locationIdParam }: LocationScopeInput) {
  const locationId = parseInt(locationIdParam);
  if (isNaN(locationId)) throw new LocationServiceError(400, "Invalid location ID");
  if (!companyId) throw new LocationServiceError(400, "No company selected");

  const location = await storage.getLocationById(locationId);
  if (!location) throw new LocationServiceError(404, "Location not found");
  if (location.companyId !== companyId) throw new LocationServiceError(403, "Access denied");
  return { locationId, companyId, location };
}

/**
 * Phase 21 (B): the settings, the location's group and the audit row commit together.
 */
async function writeLocationWhatsAppSettings(
  actor: LocationActor,
  scope: { companyId: number; locationId: number; location: CompanyLocation },
  group: GreenChat | null,
  enabled: boolean,
  oldSettings: LocationWhatsAppSettings | undefined,
  updatedSettings: LocationWhatsAppSettings
) {
  const { companyId, locationId, location } = scope;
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
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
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

/**
 * Saves the WhatsApp stock-report destination for one location. The selected
 * group is re-resolved from Green API; the client cannot inject an arbitrary
 * contact/chat ID or spoof the stored group name. Returns the location as the
 * route answers it.
 */
export async function saveLocationWhatsAppSettings(
  input: LocationScopeInput & { body: { whatsappGroupChatId?: unknown; enabled?: unknown }; actor: LocationActor }
) {
  const scope = await loadCompanyLocation(input);
  const { locationId, companyId, location } = scope;

  const requestedChatId = requestedWhatsAppChatId(input.body);
  const enabled = input.body.enabled === true;
  if (enabled && !requestedChatId) {
    throw new LocationServiceError(400, "Link a WhatsApp group before enabling stock reports");
  }

  const group = requestedChatId ? await resolveVerifiedWhatsAppGroup(requestedChatId) : null;
  const oldSettings = (await getLocationWhatsAppSettingsMap(companyId)).get(locationId);
  const updatedSettings: LocationWhatsAppSettings = {
    whatsappGroupChatId: group?.id ?? null,
    whatsappGroupName: group?.name ?? null,
    whatsappStockReportsEnabled: enabled,
  };

  await writeLocationWhatsAppSettings(input.actor, scope, group, enabled, oldSettings, updatedSettings);
  return withLocationWhatsAppSettings({ ...location, whatsappGroupChatId: group?.id ?? null }, updatedSettings);
}

/**
 * Sends a harmless text-only test to the requested group, else the stored
 * destination, else the location's group. The group is re-verified first, so
 * this cannot be used as an arbitrary WhatsApp sender. A failed audit write is non-fatal.
 */
export async function sendLocationWhatsAppTest(
  input: LocationScopeInput & { body: { whatsappGroupChatId?: unknown }; actor: LocationActor }
) {
  const { locationId, companyId, location } = await loadCompanyLocation(input);

  const requestedChatId = requestedWhatsAppChatId(input.body);
  const stored = (await getLocationWhatsAppSettingsMap(companyId)).get(locationId);
  const chatId = requestedChatId ?? stored?.whatsappGroupChatId ?? location.whatsappGroupChatId ?? null;
  if (!chatId) throw new LocationServiceError(400, "No WhatsApp group is linked to this location");

  const group = await resolveVerifiedWhatsAppGroup(chatId);
  const result = await sendWhatsAppTextToChatIdPos(
    group.id,
    `✅ Location Inventory WhatsApp test\nLocation: ${location.name}\nGroup: ${group.name}\nThe connection is working.`
  );
  if (!result.success) {
    throw new LocationServiceError(502, result.error || "WhatsApp test send failed");
  }

  try {
    await writeAuditEvent({
      userId: input.actor.userId,
      username: input.actor.username,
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

  return { message: `Test sent to ${group.name}`, groupId: group.id, groupName: group.name };
}
