import { loadCompanyExcelAppearance } from "../services/excelAppearanceSettings";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../auth";
import { writeWorkbookToResponse } from "../excelHelper";
import { validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import {
  readSackProfitability,
  SackProfitEvidenceError,
  sackProfitabilityQuerySchema,
} from "../services/retail/read-sack-profitability/readSackProfitability";
import { buildRetailSackProfitabilityWorkbook } from "../services/retail/retailSackProfitabilityWorkbook";
import { requireRetailCompany } from "./retailCompanyGuard";
import { replyToPermissionContextError } from "../lib/permissionContextReply";
import { sendHttpError } from "../lib/httpHandlers";

const input = { query: sackProfitabilityQuerySchema } satisfies RequestSchemas;
const filterLabels: Record<string, string> = {
  sackId: "Sack ID",
  sackIds: "Sack IDs",
  supplierId: "Supplier ID",
  locationId: "Location ID",
  baleType: "Bale type",
  baleTypeMissing: "Unspecified bale type only",
  category: "Category",
  search: "Search",
  articleCode: "Article code",
  importFrom: "Imported from",
  importTo: "Imported through",
  offloadFrom: "Offloaded from",
  offloadTo: "Offloaded through",
  minQuantity: "Minimum remaining quantity",
  maxQuantity: "Maximum remaining quantity",
  minPrice: "Minimum selling price (USD)",
  maxPrice: "Maximum selling price (USD)",
};

async function reportScope(req: Request, res: Response) {
  const companyId = await requireRetailCompany(req, res);
  if (!companyId) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== companyId ||
    hasRolePermission(context.role, "pos.terminal") ||
    (req.query.companyId !== undefined && Number(req.query.companyId) !== companyId)
  ) {
    res.status(403).json({
      message: "This report is available only in the active Retail company.",
    });
    return null;
  }
  const locationId = context.assignedLocationId;
  if (locationId !== null && req.query.locationId !== undefined && Number(req.query.locationId) !== locationId) {
    res.status(403).json({ message: "This report is limited to your assigned location." });
    return null;
  }
  const filters = locationId === null ? { ...req.query } : { ...req.query, locationId: String(locationId) };
  return { companyId, filters };
}

function sendFailure(res: Response, error: unknown) {
  if (res.headersSent || res.destroyed) return;
  if (error instanceof SackProfitEvidenceError) {
    res.status(409).json({
      code: "SACK_PROFIT_EVIDENCE_INCOMPLETE",
      message: error.message,
    });
    return;
  }
  if (replyToPermissionContextError(res, error)) return;
  sendHttpError(res, error, { message: "Unable to prepare the sack profitability report." });
}

export function registerRetailSackProfitabilityRoutes(app: Express) {
  app.get("/api/retail/sack-profitability", requireAuth, requireNonPOS, validateRequest(input), async (req, res) => {
    try {
      const scope = await reportScope(req, res);
      if (!scope) return;
      res.set("Cache-Control", "private, no-store");
      res.json(await readSackProfitability(scope.companyId, scope.filters));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.get(
    "/api/retail/sack-profitability/export",
    requireAuth,
    requireNonPOS,
    validateRequest(input),
    async (req, res) => {
      try {
        const scope = await reportScope(req, res);
        if (!scope) return;
        const report = await readSackProfitability(scope.companyId, scope.filters, { exportAll: true });
        const filters = Object.entries(scope.filters)
          .filter(([key, value]) => filterLabels[key] && value !== undefined && value !== "")
          .map(([key, value]) => ({
            label: filterLabels[key],
            value: String(value),
          }));
        const workbook = buildRetailSackProfitabilityWorkbook(report, {
          companyName: `Retail company #${scope.companyId}`,
          filters,
          appearance: await loadCompanyExcelAppearance(scope.companyId),
        });
        await writeWorkbookToResponse(
          workbook,
          res,
          `sack-profitability-${scope.companyId}-${report.asOf.slice(0, 10)}.xlsx`
        );
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );
}
