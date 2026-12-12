import type { Express } from "express";
import { requireAuth } from "../../../auth";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { refSacLabelRequest } from "@shared/factoryRefSacLabels";
import { prepareRefSacLabels } from "../../../services/factory/refSacLabels";
import { masterBaleRouteContext as context, masterBaleRouteFailure as fail } from "./masterBaleRouteContext";

const labelInput = { params: idParams, query: emptyQuery, body: refSacLabelRequest } satisfies RequestSchemas;

export function registerFactoryRefSacLabelRoutes(app: Express) {
  app.post("/api/factory/master-bales/:id/ref-sacs/labels", requireAuth, validateRequest(labelInput), async (req, res) => {
    try {
      const { params, body } = validatedInput(req, labelInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      const job = await prepareRefSacLabels(ctx, params.id, body, req.session.username || ctx.userId);
      res.set("Cache-Control", "private, no-store");
      return res.json(job);
    } catch (error) {
      return fail(res, error);
    }
  });
}
