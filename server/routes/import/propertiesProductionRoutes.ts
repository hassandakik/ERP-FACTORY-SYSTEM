import {
  commitPropertiesProductionOtwCutover,
  readPropertiesProductionCutoverStatus,
  productionOtwRequestDigest,
  productionOtwScopeDigest,
} from "../../services/intercompany/propertiesProductionCutoverExecution";
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";

import { runAuditRequest } from "./sendAuditResult";
import { id, date, productionCommitInput, productionDigestInput } from "./propertiesCutoverInputs";
import { actor, sendError } from "./propertiesCutoverResponses";

export function registerProductionCutoverRoutes(app: Express) {
  app.get(
    "/api/intercompany-container-trading/production-cutover-status",
    requireAuth,
    requireRole("Developer"),
    async (req, res) => {
      try {
        const query = z
          .strictObject({ erpCompanyId: z.string().regex(/^\d+$/).transform(Number).pipe(id), asOf: date })
          .parse(req.query);
        res.set("Cache-Control", "no-store");
        return res.json(await readPropertiesProductionCutoverStatus({ ...actor(req), ...query }));
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/production-cutover-review-export",
    requireAuth,
    requireRole("Developer"),
    validateRequest(productionDigestInput),
    async (req, res) => {
      try {
        const body = productionDigestInput.body.parse(req.body);
        const context = actor(req);
        const reviewed = { ...context, ...body };
        // Optional read-only export of the review. The commit independently
        // rebuilds and validates the reviewed plans in its own transaction.
        res.set("Cache-Control", "no-store");
        return res.json({
          ...context,
          asOf: body.asOf,
          reviewedBody: body,
          requestDigest: productionOtwRequestDigest(reviewed),
          scopeDigest: productionOtwScopeDigest(reviewed),
          generatedAt: new Date().toISOString(),
          productionAuthorizationGranted: false,
        });
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/production-cutover-commit",
    requireAuth,
    requireRole("Developer"),
    validateRequest(productionCommitInput),
    async (req, res) => {
      try {
        const body = productionCommitInput.body.parse(req.body);
        return await runAuditRequest(res, async () => {
          const result = await commitPropertiesProductionOtwCutover({ ...actor(req), ...body });
          res.set("Cache-Control", "no-store");
          return res.json(result);
        });
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
}
