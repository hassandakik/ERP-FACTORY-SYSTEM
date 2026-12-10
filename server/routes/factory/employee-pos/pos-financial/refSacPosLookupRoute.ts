import type { Express } from "express";
import { requireAuth } from "../../../../auth";
import { validateRequest, validatedInput, type RequestSchemas } from "../../../../lib/validateRequest";
import { refSacPosLookupQuery } from "@shared/factoryRefSacPos";
import { getActiveCompanyPermissionContext } from "../../../../services/security/activeCompanyPermissionContext";
import { lookupRefSacForPos } from "../../../../services/factory/refSacPos";
import { masterBaleRouteFailure } from "../../master-bale/masterBaleRouteContext";

const lookupInput = { query: refSacPosLookupQuery } satisfies RequestSchemas;

export function registerRefSacPosLookupRoute(app: Express) {
  app.get("/api/factory/pos/ref-sacs/lookup", requireAuth, validateRequest(lookupInput), async (req, res) => {
    try {
      const { query } = validatedInput(req, lookupInput);
      const ctx = await getActiveCompanyPermissionContext(req);
      const row = await lookupRefSacForPos(ctx, query.expectedCompanyId, query.locationId, query.reference);
      res.set("Cache-Control", "private, no-store");
      return res.json(row);
    } catch (error) {
      return masterBaleRouteFailure(res, error);
    }
  });
}
