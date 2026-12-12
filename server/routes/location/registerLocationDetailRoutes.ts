// Extracted from ./locationCrudRoutes.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth, checkPOSLocation } from "../../auth";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import * as schema from "./locationWriteSchemas";
import {
  createCompanyLocation,
  getCompanyLocationDetail,
  locationCreateFailure,
  renameCompanyLocation,
} from "../../services/locations/locationRecords";
import { answerLocationRefusal, locationActor } from "./locationServiceAnswers";

export function registerLocationDetailRoutes(app: Express) {
  app.post("/api/locations", requireAuth, validateRequest(schema.createLocationInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, schema.createLocationInput);
      const location = await createCompanyLocation({
        companyId: req.session.currentCompanyId,
        body,
        actor: locationActor(req),
      });
      res.status(201).json(location);
    } catch (error: unknown) {
      if (answerLocationRefusal(res, error)) return;
      const failure = locationCreateFailure(error, req.session.currentCompanyId);
      return res.status(failure.status).json(failure.body);
    }
  });

  // Get single location by ID
  app.get("/api/locations/:locationId", requireAuth, checkPOSLocation, async (req, res) => {
    try {
      res.json(
        await getCompanyLocationDetail({
          companyId: req.session.currentCompanyId,
          locationIdParam: req.params.locationId,
        })
      );
    } catch (error: unknown) {
      if (answerLocationRefusal(res, error)) return;
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Rename (update) location. WhatsApp destination changes intentionally use the
  // dedicated permission-protected endpoint below so this generic route cannot
  // be used to bypass the location WhatsApp management permission.
  app.patch("/api/locations/:locationId", requireAuth, validateRequest(schema.patchLocationInput), async (req, res) => {
    try {
      const updated = await renameCompanyLocation({
        companyId: req.session.currentCompanyId,
        locationIdParam: req.params.locationId,
        body: req.body,
        actor: locationActor(req),
      });
      res.json(updated);
    } catch (error: unknown) {
      if (answerLocationRefusal(res, error)) return;
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
