// Moved from server/routes/location/registerLocationDetailRoutes.ts: the per-location WhatsApp
// stock-report settings read and how they are merged into a location response.
import { getErrorDetails } from "@shared/errorUtils";
import { pool } from "../../db";

export type LocationWhatsAppSettings = {
  whatsappGroupChatId: string | null;
  whatsappGroupName: string | null;
  whatsappStockReportsEnabled: boolean;
};

export async function getLocationWhatsAppSettingsMap(
  companyId: number
): Promise<Map<number, LocationWhatsAppSettings>> {
  try {
    const result = await pool.query(
      `SELECT location_id, whatsapp_group_chat_id, whatsapp_group_name, enabled
         FROM location_whatsapp_stock_reports
        WHERE company_id = $1`,
      [companyId]
    );
    return new Map(
      result.rows.map((row) => [
        Number(row.location_id),
        {
          whatsappGroupChatId: row.whatsapp_group_chat_id ?? null,
          whatsappGroupName: row.whatsapp_group_name ?? null,
          whatsappStockReportsEnabled: row.enabled === true,
        },
      ])
    );
  } catch (error) {
    // Startup migrations create this table before routes are served. Keeping the
    // fallback makes older test fixtures and partially migrated dev databases
    // readable instead of turning the whole Location Inventory page into a 500.
    if (getErrorDetails(error).code === "42P01") return new Map();
    throw error;
  }
}

export function withLocationWhatsAppSettings(location: Record<string, unknown>, settings?: LocationWhatsAppSettings) {
  const legacyChatId = location.whatsappGroupChatId ?? null;
  return {
    ...location,
    whatsappGroupChatId: settings?.whatsappGroupChatId ?? legacyChatId,
    whatsappGroupName: settings?.whatsappGroupName ?? null,
    whatsappStockReportsEnabled: settings?.whatsappStockReportsEnabled ?? Boolean(legacyChatId),
  };
}
