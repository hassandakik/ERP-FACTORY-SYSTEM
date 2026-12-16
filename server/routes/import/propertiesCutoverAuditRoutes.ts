import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { TradingImportError } from "../../services/intercompany/container-trading-workbook/containerTradingWorkbook";
import {
  capturePropertiesCutoverBaseline,
  previewPropertiesSupplierMappings,
  freezePropertiesPhase2Review,
} from "../../services/intercompany/capture-cutover-baseline/capturePropertiesCutoverBaseline";

import { previewSupplierCentralization } from "../../services/intercompany/supplierCentralizationService";
import { readCentralizedSupplierHistory } from "../../services/intercompany/read-centralized-supplier-history/readCentralizedSupplierHistory";
import { preparePropertiesParentCutoverPlan } from "../../services/intercompany/prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import {
  previewHistoricalOtwConversion,
  compactPropertiesCutoverBaseline,
  previewQuickPropertiesCutover,
} from "../../services/intercompany/historical-otw-conversion/historicalOtwConversionService";
import { runAuditRequest, sendAuditResult } from "./sendAuditResult";
import {
  id,
  date,
  mappingInput,
  phase2FreezeInput,
  transferPreviewInput,
  parentCutoverPreviewInput,
  historicalPreviewInput,
} from "./propertiesCutoverInputs";
import { actor, sendError } from "./propertiesCutoverResponses";
import { registerProductionCutoverRoutes } from "./propertiesProductionRoutes";
import { registerTestCutoverRoutes } from "./propertiesTestRoutes";

export function registerPropertiesCutoverAuditRoutes(app: Express) {
  app.get(
    "/api/intercompany-container-trading/cutover-baseline",
    requireAuth,
    requireRole("Developer"),
    async (req, res) => {
      try {
        const query = z
          .strictObject({
            erpCompanyId: z.string().regex(/^\d+$/).transform(Number).pipe(id),
            asOf: date,
            compact: z.literal("1").optional(),
          })
          .parse(req.query);
        const { compact, ...params } = query;
        const input = { ...actor(req), ...params };
        return await runAuditRequest(res, async (signal) => {
          const baseline = await capturePropertiesCutoverBaseline(input);
          return sendAuditResult(res, compact === "1" ? compactPropertiesCutoverBaseline(baseline) : baseline, signal);
        });
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  // POST is a read-only computation: it does not persist mappings, journals or a migration job.
  app.post(
    "/api/intercompany-container-trading/cutover-mapping-preview",
    requireAuth,
    requireRole("Developer"),
    validateRequest(mappingInput),
    async (req, res) => {
      try {
        const input = mappingInput.body.parse(req.body);
        const request = { ...actor(req), ...input };
        return await runAuditRequest(res, async (signal) =>
          sendAuditResult(res, await previewPropertiesSupplierMappings(request), signal)
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/phase2-review-freeze",
    requireAuth,
    requireRole("Developer"),
    validateRequest(phase2FreezeInput),
    async (req, res) => {
      try {
        const input = { ...actor(req), ...phase2FreezeInput.body.parse(req.body) };
        return await runAuditRequest(res, async (signal) =>
          sendAuditResult(res, await freezePropertiesPhase2Review(input), signal)
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/supplier-transfer-preview",
    requireAuth,
    requireRole("Developer"),
    validateRequest(transferPreviewInput),
    async (req, res) => {
      try {
        const input = transferPreviewInput.body.parse(req.body);
        const request = { ...actor(req), ...input };
        return await runAuditRequest(res, async (signal) =>
          sendAuditResult(res, await previewSupplierCentralization(request), signal)
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.get(
    "/api/intercompany-container-trading/supplier-history",
    requireAuth,
    requireRole("Developer"),
    async (req, res) => {
      try {
        const query = z
          .strictObject({
            targetSupplierId: z.string().regex(/^\d+$/).transform(Number).pipe(id),
            asOf: date.optional(),
          })
          .parse(req.query);
        const result = await readCentralizedSupplierHistory({ ...actor(req), ...query });
        res.set("Cache-Control", "no-store");
        return res.json(result);
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/parent-cutover-preview",
    requireAuth,
    requireRole("Developer"),
    validateRequest(parentCutoverPreviewInput),
    async (req, res) => {
      try {
        const input = parentCutoverPreviewInput.body.parse(req.body);
        const request = { ...actor(req), ...input };
        return await runAuditRequest(res, async (signal) => {
          const baseline = await capturePropertiesCutoverBaseline(request);
          if (baseline.digest !== input.baselineDigest)
            throw new TradingImportError(409, "Accounting evidence changed; capture a new baseline");
          const result = (() => {
            try {
              return preparePropertiesParentCutoverPlan(baseline, input);
            } catch (error) {
              throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid parent cutover plan");
            }
          })();
          return sendAuditResult(res, result, signal);
        });
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/historical-otw-preview",
    requireAuth,
    requireRole("Developer"),
    validateRequest(historicalPreviewInput),
    async (req, res) => {
      try {
        const input = historicalPreviewInput.body.parse(req.body);
        const verifiedActor = actor(req);
        return await runAuditRequest(res, async (signal) =>
          sendAuditResult(
            res,
            "otw" in input
              ? await previewQuickPropertiesCutover({ ...verifiedActor, ...input })
              : await previewHistoricalOtwConversion({ ...verifiedActor, ...input }),
            signal
          )
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  registerProductionCutoverRoutes(app);
  registerTestCutoverRoutes(app);
}
