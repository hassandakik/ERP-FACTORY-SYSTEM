// Legacy WhatsApp group write through PATCH /api/locations/:id. Moved from
// server/routes/location/locationWhatsappLegacyCompatibilityRoutes.ts; the route now only
// parses the request and answers.
import { sql } from "drizzle-orm";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { writeAuditEvent } from "../audit";
import { LocationServiceError, type LocationActor } from "./locationServiceError";
import { requestedWhatsAppChatId, resolveVerifiedWhatsAppGroup } from "./locationWhatsAppSettingsService";

const refuseSelection = (message: string) => new LocationServiceError(400, message);

/**
 * Renames the location (when a name is given) and sets its WhatsApp group,
 * mirroring the destination into the stock-report configuration. The group is
 * verified against the connected account. A legacy group assignment never opts
 * a location into stock reports; existing enablement is kept. Returns the
 * location as the route answers it.
 */
export async function updateLegacyLocationWhatsAppGroup(input: {
  companyId: number | undefined;
  locationIdParam: string;
  body: { name?: unknown; whatsappGroupChatId?: unknown };
  actor: LocationActor;
}) {
  const { companyId, body, actor } = input;
  const locationId = Number.parseInt(input.locationIdParam, 10);
  if (!Number.isFinite(locationId)) throw LocationServiceError.withCode(400, "INVALID_LOCATION_ID");
  if (!companyId) throw new LocationServiceError(400, "No company selected");

  const location = await storage.getLocationById(locationId);
  if (!location) throw new LocationServiceError(404, "Location not found");
  if (location.companyId !== companyId) throw new LocationServiceError(403, "Access denied");

  const requestedName = typeof body.name === "string" && body.name.trim() ? body.name.trim() : location.name;
  const requestedChatId = requestedWhatsAppChatId(body);
  const match = requestedChatId ? await resolveVerifiedWhatsAppGroup(requestedChatId, refuseSelection) : null;
  const group = match ? { id: match.id, name: match.name } : null;

  const currentConfig = await pool.query(
    `SELECT enabled, whatsapp_group_chat_id, whatsapp_group_name
       FROM location_whatsapp_stock_reports
      WHERE location_id = $1 AND company_id = $2`,
    [locationId, companyId]
  );
  const previous = currentConfig.rows[0];
  const reportEnabled = group ? previous?.enabled === true : false;

  // Phase 21 (B): the location, its report settings and the audit row
  // commit together (the audit ran after commit and was non-fatal).
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE locations
         SET name = ${requestedName},
             whatsapp_group_chat_id = ${group?.id ?? null}
       WHERE id = ${locationId} AND company_id = ${companyId}
    `);
    await tx.execute(sql`
      INSERT INTO location_whatsapp_stock_reports (
        location_id, company_id, whatsapp_group_chat_id, whatsapp_group_name, enabled, updated_at
      )
      VALUES (${locationId}, ${companyId}, ${group?.id ?? null}, ${group?.name ?? null}, ${reportEnabled}, now())
      ON CONFLICT (location_id) DO UPDATE SET
        company_id = EXCLUDED.company_id,
        whatsapp_group_chat_id = EXCLUDED.whatsapp_group_chat_id,
        whatsapp_group_name = EXCLUDED.whatsapp_group_name,
        enabled = EXCLUDED.enabled,
        updated_at = now()
    `);
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId,
        action: "update_location_whatsapp_group_legacy",
        tableName: "location_whatsapp_stock_reports",
        recordId: locationId,
        recordIdentifier: requestedName,
        changes: {
          ...(requestedName !== location.name ? { name: { old: location.name, new: requestedName } } : {}),
          whatsappGroupChatId: {
            old: previous?.whatsapp_group_chat_id ?? location.whatsappGroupChatId ?? null,
            new: group?.id ?? null,
          },
          whatsappGroupName: {
            old: previous?.whatsapp_group_name ?? null,
            new: group?.name ?? null,
          },
          enabled: {
            old: previous?.enabled === true,
            new: reportEnabled,
          },
        },
      },
      tx
    );
  });

  const updated = await storage.getLocationById(locationId);
  if (!updated) throw new LocationServiceError(404, "Location not found after update");

  return {
    ...updated,
    whatsappGroupChatId: group?.id ?? null,
    whatsappGroupName: group?.name ?? null,
    whatsappStockReportsEnabled: reportEnabled,
  };
}
