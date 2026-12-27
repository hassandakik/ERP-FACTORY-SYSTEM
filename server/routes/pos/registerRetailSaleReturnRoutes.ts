// Extracted from ./retailPosRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import type { Express, Request, Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { listRetailPaymentAccounts } from "../../services/retail/retailPaymentAccounts";
import { retailPosSales } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { retailReturnRefusal } from "../../services/pos/retailCheckoutPolicy";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import { loadSaleResponse, loadSaleResponses } from "../../services/retail/retail-sale/retailSaleService";

import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { returnInput } from "./registerRetailCartRoutes";
import { registerRetailSaleCreateRoutes } from "./registerRetailSaleCreateRoutes";
import { returnRetailSale } from "../../services/pos/returnRetailSale";

export function registerRetailSaleReturnRoutes(app: Express) {
  registerRetailSaleCreateRoutes(app);

  app.get("/api/pos/retail/sales", requireAuth, listRecentRetailSales);

  app.get("/api/pos/retail/payment-accounts", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      res.json(await listRetailPaymentAccounts(companyId));
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.post("/api/pos/retail/sales/:saleId/returns", requireAuth, validateRequest(returnInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const { params, body } = validatedInput(req, returnInput);
      const saleId = params.saleId;
      const scope = await requireRetailLocationScope(req, res, companyId, body.locationId);
      if (!scope) return;
      await ensureCompanyLocation(companyId, body.locationId);
      const showCost =
        !hasRolePermission(scope.role, "pos.terminal") && (await hasCompanyFeaturePermissions(req, ["fld_cost_price"]));
      const userId = currentUserId(req);
      const refusal = await retailReturnRefusal({ companyId, saleId, role: scope.role, ...body });
      if (refusal) return res.status(refusal.status).json(refusal.body);

      const result = await returnRetailSale({ companyId, saleId, body, userId, requestUsername: req.user?.username });

      res.status(result.replayed ? 200 : 201).json({
        returnId: result.returnId,
        replayed: result.replayed,
        // Exact amounts inside; a number only in the response.
        refundAmount: result.refundAmount.toDecimalPlaces(2).toNumber(),
        refundTaxAmount: result.refundTaxAmount.toDecimalPlaces(2).toNumber(),
        refundValue: result.refundValue.toNumber(),
        ...(showCost ? { costValue: result.costValue.toNumber() } : {}),
        sale: await loadSaleResponse(companyId, saleId),
      });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}

async function recentRetailSales(companyId: number, locationId: number, limit: number) {
  const sales = await db
    .select({ id: retailPosSales.id })
    .from(retailPosSales)
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.locationId, locationId)))
    .orderBy(desc(retailPosSales.createdAt))
    .limit(limit);
  const saleIds = sales.map((sale) => sale.id);
  return loadSaleResponses(companyId, saleIds);
}

async function listRecentRetailSales(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    const locationId = Number(req.query.locationId);
    const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
    if (!Number.isInteger(locationId) || locationId <= 0)
      return res.status(400).json({ message: "Location is required" });
    const scope = await requireRetailLocationScope(req, res, companyId, locationId);
    if (!scope) return;
    await ensureCompanyLocation(companyId, locationId);
    const details = await recentRetailSales(companyId, locationId, limit);
    res.json(details);
  } catch (error) {
    res.status(400).json({ message: getErrorMessage(error) });
  }
}
