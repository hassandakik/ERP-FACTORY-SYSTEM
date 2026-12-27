import type { Express } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import {
  assertActiveCompanyAccess,
  getAccessibleCompanyIds,
  isPrivilegedRole,
  resolveAuthorizedCompanyId,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";

import { purchaseOrders } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { parseListPagination, wantsListPagination } from "../../lib/listPagination";
import { loadSupplierPurchaseOrdersPage } from "../../services/vouchers/loadSupplierPurchaseOrdersPage";

const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };

export function registerSupplierPurchaseOrderPaginationRoutes(app: Express): void {
  app.get("/api/suppliers/:supplierId/purchase-orders", requireAuth, async (req, res) => {
    try {
      const supplierId = Number.parseInt(req.params.supplierId, 10);
      if (!Number.isInteger(supplierId)) {
        return res.status(400).json({ message: "Invalid supplier ID" });
      }
      const access = await assertActiveCompanyAccess(req);
      const companyIds =
        req.query.companyId != null
          ? [await resolveAuthorizedCompanyId(req, req.query.companyId)]
          : req.query.includeAccessibleCompanies === "1" && isPrivilegedRole(access.role)
            ? [...(await getAccessibleCompanyIds(access.userId))].sort((left, right) => left - right)
            : [access.activeCompanyId];
      if (!companyIds.length) return res.status(403).json({ message: "No accessible companies" });

      const [supplier] = await db
        .select({ id: companyScopedSuppliers.id })
        .from(companyScopedSuppliers)
        .where(
          and(
            eq(companyScopedSuppliers.id, supplierId),
            inArray(companyScopedSuppliers.companyId, companyIds),
            isNull(companyScopedSuppliers.deletedAt)
          )
        )
        .limit(1);
      if (!supplier) return res.status(404).json({ message: "Supplier not found" });

      const { page, limit, offset } = parseListPagination(req.query, PAGE_SIZES);
      const condition = and(eq(purchaseOrders.supplierId, supplierId), inArray(purchaseOrders.companyId, companyIds));
      const structured = wantsListPagination(req.query);
      const { total, totalPages, attributedRows } = await loadSupplierPurchaseOrdersPage({
        condition,
        structured,
        limit,
        offset,
        companyIds,
      });
      res.setHeader("X-Total-Count", String(total));
      res.setHeader("X-Page", String(page));
      res.setHeader("X-Page-Size", String(limit));
      res.setHeader("X-Total-Pages", String(totalPages));
      res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");

      if (!structured) return res.json(attributedRows);
      return res.json({
        items: attributedRows,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      });
    } catch (error: unknown) {
      return sendCompanyAccessError(res, error);
    }
  });
}
