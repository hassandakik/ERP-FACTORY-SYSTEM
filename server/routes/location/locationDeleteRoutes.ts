import type { Express } from "express";
import { requireAuth } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest } from "../../lib/validateRequest";
import { archiveCompanyLocation } from "../../services/locations/locationArchive";
import { deleteLocationInput } from "./locationWriteSchemas";
import { answerLocationRefusal, locationActor } from "./locationServiceAnswers";

export function registerLocationDeleteRoutes(app: Express) {
  app.delete("/api/locations/:locationId", requireAuth, validateRequest(deleteLocationInput), async (req, res) => {
    try {
      const archived = await archiveCompanyLocation({
        companyId: req.session.currentCompanyId,
        locationIdParam: req.params.locationId,
        actor: locationActor(req),
      });
      res.json({
        success: true,
        id: archived.id,
        name: archived.name,
        message: "Location deleted",
      });
    } catch (error: unknown) {
      if (answerLocationRefusal(res, error)) return;
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
