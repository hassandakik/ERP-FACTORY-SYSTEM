import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { requireExportAccess } from "../../lib/permissionMiddleware";
import { validateRequest } from "../../lib/validateRequest";
import * as schema from "./locationWriteSchemas";
import { fetchGreenApiChats, getPosWaSettings, sendWhatsAppTextToChatIdPos } from "../../services/whatsappService";
import {
  registerLocationDetailRoutes,
  getLocationWhatsAppSettingsMap,
  withLocationWhatsAppSettings,
  type LocationWhatsAppSettings,
} from "./registerLocationDetailRoutes";
import {
  auditWhatsAppTestSend,
  isWhatsAppSelectionError,
  loadSessionCompanyLocation,
  requestedWhatsAppChatId,
  resolveVerifiedWhatsAppGroup,
  saveLocationWhatsAppSettings,
  whatsAppTestChatId,
} from "./locationWhatsAppSettingsWrite";

const LOCATION_WHATSAPP_PERMISSION = "exp_whatsapp_send";

export function registerLocationCrudRoutes(app: Express) {
  app.get("/api/locations", requireAuth, async (req, res) => {
    try {
      const companyId = req.query.companyId ? parseInt(req.query.companyId as string) : req.session.currentCompanyId;

      if (!companyId) {
        return res.status(400).json({ message: "No company selected or specified" });
      }

      const [companyLocations, whatsappSettings] = await Promise.all([
        storage.getAllLocations(companyId),
        getLocationWhatsAppSettingsMap(companyId),
      ]);
      res.json(
        companyLocations.map((location) => withLocationWhatsAppSettings(location, whatsappSettings.get(location.id)))
      );
    } catch (error: unknown) {
      logger.error("[/api/locations] Error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Capability probe used by the Location Inventory UI. It intentionally goes
  // through the same permission middleware as every WhatsApp management write.
  app.get(
    "/api/location-inventory/whatsapp/capability",
    requireAuth,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    async (_req, res) => {
      res.json({ canManage: true });
    }
  );

  // Dedicated group picker for Location Inventory. Only groups from the same
  // WhatsApp instance used by POS/location messaging are returned; contacts are
  // excluded so a stock report cannot accidentally be configured to a person.
  app.get(
    "/api/location-inventory/whatsapp/groups",
    requireAuth,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    async (_req, res) => {
      try {
        const settings = await getPosWaSettings();
        if (!settings?.instanceId || !settings?.apiToken) {
          return res.status(400).json({ message: "WhatsApp credentials are not configured" });
        }
        const chats = await fetchGreenApiChats(settings.instanceId, settings.apiToken);
        res.json(chats.filter((chat) => chat.type === "group" || chat.id.endsWith("@g.us")));
      } catch (error: unknown) {
        res.status(502).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerLocationDetailRoutes(app);

  // Save the WhatsApp stock-report destination for one location. The selected
  // group is re-resolved from Green API server-side; the client cannot inject an
  // arbitrary contact/chat ID or spoof the stored group name.
  app.put(
    "/api/locations/:locationId/whatsapp-settings",
    requireAuth,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    validateRequest(schema.locationWhatsappSettingsInput),
    async (req, res) => {
      try {
        const scope = await loadSessionCompanyLocation(req);
        if ("status" in scope) return res.status(scope.status).json({ message: scope.message });
        const { locationId, companyId, location } = scope;

        const requestedChatId = requestedWhatsAppChatId(req.body);
        const enabled = req.body.enabled === true;

        if (enabled && !requestedChatId) {
          return res.status(400).json({ message: "Link a WhatsApp group before enabling stock reports" });
        }

        const group = requestedChatId ? await resolveVerifiedWhatsAppGroup(requestedChatId) : null;
        const oldSettings = (await getLocationWhatsAppSettingsMap(companyId)).get(locationId);

        const updatedSettings: LocationWhatsAppSettings = {
          whatsappGroupChatId: group?.id ?? null,
          whatsappGroupName: group?.name ?? null,
          whatsappStockReportsEnabled: enabled,
        };

        await saveLocationWhatsAppSettings({
          session: req.session,
          companyId,
          locationId,
          location,
          group,
          enabled,
          oldSettings,
          updatedSettings,
        });

        res.json(
          withLocationWhatsAppSettings({ ...location, whatsappGroupChatId: group?.id ?? null }, updatedSettings)
        );
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        if (isWhatsAppSelectionError(message)) {
          return res.status(400).json({ message });
        }
        logger.error("[location-whatsapp-settings] Error", { error });
        res.status(500).json({ message });
      }
    }
  );

  // Sends a harmless text-only test to the currently selected group. If the UI
  // passes a not-yet-saved group, it is revalidated against the connected account
  // before sending so this route cannot be used as an arbitrary WhatsApp sender.
  app.post(
    "/api/locations/:locationId/whatsapp-test",
    requireAuth,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    validateRequest(schema.locationWhatsappTestInput),
    async (req, res) => {
      try {
        const scope = await loadSessionCompanyLocation(req);
        if ("status" in scope) return res.status(scope.status).json({ message: scope.message });
        const { locationId, companyId, location } = scope;

        const requestedChatId = requestedWhatsAppChatId(req.body);
        const chatId = await whatsAppTestChatId(companyId, locationId, location, requestedChatId);
        if (!chatId) return res.status(400).json({ message: "No WhatsApp group is linked to this location" });

        const group = await resolveVerifiedWhatsAppGroup(chatId);
        const result = await sendWhatsAppTextToChatIdPos(
          group.id,
          `✅ Location Inventory WhatsApp test\nLocation: ${location.name}\nGroup: ${group.name}\nThe connection is working.`
        );
        if (!result.success) {
          return res.status(502).json({ message: result.error || "WhatsApp test send failed" });
        }

        await auditWhatsAppTestSend(req.session, companyId, locationId, location, group);

        res.json({ message: `Test sent to ${group.name}`, groupId: group.id, groupName: group.name });
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        if (isWhatsAppSelectionError(message)) {
          return res.status(400).json({ message });
        }
        logger.error("[location-whatsapp-test] Error", { error });
        res.status(500).json({ message });
      }
    }
  );
}
