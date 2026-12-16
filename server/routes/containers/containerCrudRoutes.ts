import { linkedReceiptEffectiveSql } from "../../services/intercompany/linkedReceiptEffectiveSql";
import { getErrorMessage } from "../../lib/httpHandlers";
import { getSessionUserId } from "../../lib/requestContext";
import type { Express } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole, requireNonPOS } from "../../auth";
import { logAudit } from "../helpers/_helpers";
import { stockItems, containers, purchaseOrders, poLineItems, stockGrades, stockCategories } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { eq, and, or, sql } from "drizzle-orm";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { registerContainerListCreateRoutes } from "./registerContainerListCreateRoutes";
import {
  emptyBody,
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { getContainerDetail } from "./containerDetailRoute";

const deleteContainerInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerContainerCrudRoutes(app: Express) {
  registerContainerListCreateRoutes(app);

  // ── Bulk OTW line-items (replaces N individual /api/containers/:id fan-out) ─
  // MUST be registered BEFORE the /:id route to avoid being swallowed by it.
  app.get("/api/containers/otw-items", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const companyId = req.session.currentCompanyId;
      const hasTradeTable = await hasIntercompanyTradesTable();
      const receiptSchema = hasTradeTable
        ? await db.execute<{ present: boolean }>(
            sql`SELECT to_regclass('public.intercompany_destination_receipts') IS NOT NULL AS present`
          )
        : null;
      const hasReceipts = receiptSchema?.rows[0]?.present === true;
      const visibility = hasTradeTable
        ? or(
            eq(containers.companyId, companyId),
            sql`EXISTS (
        SELECT 1 FROM intercompany_trades t WHERE t.physical_container_id=${containers.id}
          AND t.source_company_id=${containers.companyId} AND t.destination_company_id=${companyId}
          AND t.destination_po_id=${purchaseOrders.id} AND t.state='active')`
          )
        : eq(containers.companyId, companyId);
      const unreceived = hasReceipts
        ? sql`NOT EXISTS (
        SELECT 1 FROM intercompany_trades t JOIN intercompany_destination_receipts r
          ON r.trade_id=t.id AND r.destination_company_id=t.destination_company_id
        CROSS JOIN LATERAL (${sql.raw(linkedReceiptEffectiveSql)}) effective
        WHERE effective.state='active' AND t.physical_container_id=${containers.id} AND t.source_company_id=${containers.companyId}
          AND (t.source_company_id=${companyId} OR t.destination_company_id=${companyId}) AND t.state='active'
          AND NOT EXISTS (SELECT 1 FROM intercompany_audit_events rev WHERE rev.event_type='intercompany-linked-receipt-reversed' AND rev.event_key='ic-linked-receipt-reversed:'||r.id))`
        : undefined;

      const rows = await db
        .select({
          stockItemCode: stockItems.code,
          stockItemName: sql<string>`COALESCE(
            CASE WHEN ${stockItems.deletedAt} IS NULL THEN ${stockItems.name} ELSE NULL END,
            ${poLineItems.itemName}
          )`,
          quantity: poLineItems.quantity,
          totalCost: poLineItems.lineTotal,
          rate: poLineItems.rate,
          containerNumber: containers.containerNumber,
          supplierId: purchaseOrders.supplierId,
          supplierName: sql<string>`COALESCE(${companyScopedSuppliers.legalName}, 'Unknown')`,
          importDate: containers.importDate,
          gradeId: stockItems.gradeId,
          gradeName: stockGrades.name,
          categoryId: stockItems.categoryId,
          categoryName: stockCategories.name,
        })
        .from(containers)
        .innerJoin(purchaseOrders, eq(purchaseOrders.containerId, containers.id))
        .innerJoin(poLineItems, eq(poLineItems.poId, purchaseOrders.id))
        .leftJoin(stockItems, and(eq(stockItems.id, poLineItems.stockItemId), eq(stockItems.companyId, companyId)))
        .leftJoin(stockGrades, eq(stockGrades.id, stockItems.gradeId))
        .leftJoin(stockCategories, eq(stockCategories.id, stockItems.categoryId))
        .leftJoin(
          companyScopedSuppliers,
          and(eq(companyScopedSuppliers.id, purchaseOrders.supplierId), eq(companyScopedSuppliers.companyId, companyId))
        )
        .where(and(visibility, eq(purchaseOrders.companyId, companyId), eq(containers.status, "OTW"), unreceived));

      res.json(rows);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Get container details with POs, line items, and charges
  app.get("/api/containers/:id", requireAuth, requireNonPOS, getContainerDetail);

  // Offload container to location (ERP only — SP companies must use /api/sp/offload)

  app.delete(
    "/api/containers/:id",
    requireAuth,
    requireRole("Admin"),
    validateRequest(deleteContainerInput),
    async (req, res) => {
      try {
        const { id } = validatedInput(req, deleteContainerInput).params;

        const existingContainer = await storage.getContainerById(id);
        if (!existingContainer) {
          return res.status(404).json({ message: "Container not found" });
        }

        // Verify container belongs to current company
        if (existingContainer.companyId !== req.session.currentCompanyId) {
          return res.status(403).json({
            message: "Access denied: Container belongs to a different company",
          });
        }

        // Phase 21 (B): the delete audit is written on the deletion's transaction.
        await storage.deleteContainer(
          id,
          {
            userId: req.session.userId ?? "unknown",
            username: req.session.username || "unknown",
          },
          async (tx) => {
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || "unknown",
                companyId: req.session.currentCompanyId,
                action: "delete",
                tableName: "containers",
                recordId: existingContainer.id,
                recordIdentifier: existingContainer.containerNumber || `Container #${id}`,
                changes: {
                  containerNumber: { old: existingContainer.containerNumber },
                  status: { old: existingContainer.status },
                  importDate: { old: existingContainer.importDate },
                },
              },
              tx
            );
          }
        );
        res.json({ message: "Container deleted successfully" });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Backfill voucher entries for existing POs
}
