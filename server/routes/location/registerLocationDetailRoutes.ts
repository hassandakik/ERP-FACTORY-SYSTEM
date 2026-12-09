// Extracted from ./locationCrudRoutes.ts
import { getErrorDetails } from "@shared/errorUtils";
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { pool } from "../../db";
import { storage } from "../../storage";
import { requireAuth, checkPOSLocation } from "../../auth";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import * as schema from "./locationWriteSchemas";
import {
  assignLocationCode,
  createLocationWithAudit,
  locationCreateFailure,
  locationPatchPayload,
  updateLocationWithAudit,
} from "./locationDetailWrites";
import { apiError } from "@shared/i18n/serverMessages";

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

export function registerLocationDetailRoutes(app: Express) {
  app.post("/api/locations", requireAuth, validateRequest(schema.createLocationInput), async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const { body } = validatedInput(req, schema.createLocationInput);
      const parsed = { ...body, companyId: req.session.currentCompanyId };

      if (!(await assignLocationCode(req, parsed))) {
        return res.status(409).json({ message: "Location code already exists. Choose another code or name." });
      }

      const location = await createLocationWithAudit(req.session, parsed);
      res.status(201).json(location);
    } catch (error: unknown) {
      const failure = locationCreateFailure(error, req.session.currentCompanyId);
      return res.status(failure.status).json(failure.body);
    }
  });

  // Get single location by ID
  app.get("/api/locations/:locationId", requireAuth, checkPOSLocation, async (req, res) => {
    try {
      const locationId = parseInt(req.params.locationId);
      if (isNaN(locationId)) {
        return res.status(400).json(apiError("INVALID_LOCATION_ID"));
      }

      const location = await storage.getLocationById(locationId);
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }

      // Verify location belongs to current company
      if (location.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Access denied: Location belongs to a different company",
        });
      }

      const settingsMap = await getLocationWhatsAppSettingsMap(location.companyId);
      res.json(withLocationWhatsAppSettings(location, settingsMap.get(location.id)));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Rename (update) location. WhatsApp destination changes intentionally use the
  // dedicated permission-protected endpoint below so this generic route cannot
  // be used to bypass the location WhatsApp management permission.
  app.patch("/api/locations/:locationId", requireAuth, validateRequest(schema.patchLocationInput), async (req, res) => {
    try {
      const locationId = parseInt(req.params.locationId);
      if (isNaN(locationId)) return res.status(400).json(apiError("INVALID_LOCATION_ID"));

      const location = await storage.getLocationById(locationId);
      if (!location) return res.status(404).json({ message: "Location not found" });
      if (location.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({ message: "Access denied" });
      }

      const patch = locationPatchPayload(req.body);
      if ("error" in patch) return res.status(400).json({ message: patch.error });

      const updated = await updateLocationWithAudit(req.session, location, locationId, patch.payload);
      res.json(updated);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
