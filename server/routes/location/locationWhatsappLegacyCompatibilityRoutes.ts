import type { Express } from "express";
import { requireAuth } from "../../auth";
import { requireExportAccess } from "../../lib/permissionMiddleware";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { validateRequest } from "../../lib/validateRequest";
import { updateLegacyLocationWhatsAppGroup } from "../../services/locations/locationWhatsAppLegacyService";
import { legacyLocationWhatsappInput } from "./locationWriteSchemas";
import { answerLocationRefusal, locationActor } from "./locationServiceAnswers";

const LOCATION_WHATSAPP_PERMISSION = "exp_whatsapp_send";

/**
 * Compatibility shim for older Location/POS settings clients that still write
 * whatsappGroupChatId through PATCH /api/locations/:id.
 *
 * The main CRUD route deliberately rejects WhatsApp fields so they cannot bypass
 * the dedicated permission boundary. This route is registered first, handles
 * only legacy WhatsApp writes, applies the same group validation + company scope,
 * and mirrors the destination into the location stock-report configuration.
 */
export function registerLocationWhatsappLegacyCompatibilityRoutes(app: Express) {
  app.patch(
    "/api/locations/:locationId",
    (req, _res, next) => {
      if (req.body?.whatsappGroupChatId === undefined) {
        next("route");
        return;
      }
      next();
    },
    requireAuth,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    validateRequest(legacyLocationWhatsappInput),
    async (req, res) => {
      try {
        const updated = await updateLegacyLocationWhatsAppGroup({
          companyId: req.session.currentCompanyId,
          locationIdParam: req.params.locationId,
          body: req.body,
          actor: locationActor(req),
        });
        res.json(updated);
      } catch (error: unknown) {
        if (answerLocationRefusal(res, error)) return;
        logger.error("[location-whatsapp-legacy] Error", { error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
