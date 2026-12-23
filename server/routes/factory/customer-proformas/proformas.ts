import { requireFactoryReportReadAccess } from "../../../services/security/factoryReportReadAccess";
/**
 * factoryCustomerProformaRoutes: FactoryCustomerProformaCrud endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { errorStatus, getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { resultRows } from "../../../lib/queryResult";
import { syncProformaReservations } from "../stock-allocation-v2/_stockReservationHelper";
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { deleteProformaInput, updateProformaInput } from "./customerProformaRouteSchemas";
import {
  factoryBaleProducts,
  customerProformas,
  customerProformaLines,
  customers,
  proformaStockReservations,
} from "@shared/schema";
import { eq, and, sql, inArray, isNull } from "drizzle-orm";
import { getProformaCapacitySnapshot } from "../customer-orders/proforma-capacity/proformaCapacity";
import { normalizeProformaDestination } from "./destination";
import {
  saveProformaLineChanges,
  type ProformaLineChanges,
} from "../../../services/factory/customer-proformas/saveProformaLineChanges";
import { loadProformaPriceDefaults } from "./proformaPriceDefaults";
import { repriceOpenLoadings } from "./registerProformaLineUpdateRoute";
import { registerProformaListRoute, type ProformaLineRow } from "./registerProformaListRoute";
import { apiError } from "@shared/i18n/serverMessages";
import {
  maskProformaLine,
  proformaFromRow,
  proformaProductNames,
  withCatalogueDetails,
  type ProformaRow,
} from "./proformaReadModel";

export function registerFactoryCustomerProformaCrudRoutes(app: Express) {
  // Authoritative capacity read contract. Keep the summary list compact; screens
  // that need live progress fetch this one snapshot instead of re-deriving it.
  app.get("/api/factory/customer-proformas/:id/capacity", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const proformaId = parseId(req.params.id);
      if (proformaId === null) return res.status(400).json({ message: "Invalid id" });
      const currentOrderId = parseOptionalId(req.query.currentOrderId);
      if (req.query.currentOrderId !== undefined && req.query.currentOrderId !== "" && currentOrderId === null) {
        return res.status(400).json({ message: "Invalid currentOrderId" });
      }

      const snapshot = await getProformaCapacitySnapshot(db, { companyId, proformaId, currentOrderId });
      if (!snapshot) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

      const sourceLines = await db
        .select({ articleCode: customerProformaLines.articleCode, productName: customerProformaLines.productName })
        .from(customerProformaLines)
        .where(eq(customerProformaLines.proformaId, proformaId));
      const sourceCodes = [...new Set(sourceLines.map((line) => line.articleCode).filter(Boolean))];
      const catalogueProducts: { articleCode: string | null; name: string | null }[] = [];
      if (sourceCodes.length > 0) {
        const products = await db
          .select({ articleCode: factoryBaleProducts.articleCode, name: factoryBaleProducts.name })
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.companyId, companyId),
              inArray(factoryBaleProducts.articleCode, sourceCodes),
              isNull(factoryBaleProducts.deletedAt)
            )
          );
        catalogueProducts.push(...products);
      }
      const productNames = proformaProductNames(sourceLines, catalogueProducts);

      res.set("Cache-Control", "private, no-store");
      return res.json({
        ...snapshot,
        articles: snapshot.articles.map((article) => ({
          ...article,
          productName: productNames.get(article.normalizedArticleCode) || article.articleCode,
        })),
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  /* Single proforma by ID — used by EditProformaV5Drawer and lazy detail readers. */
  app.get("/api/factory/customer-proformas/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const id = parseId(req.params.id);
      if (id === null) return res.status(400).json({ message: "Invalid id" });
      const reportAccess = await requireFactoryReportReadAccess(req, res, companyId, { comparisonKind: "proforma" });
      if (!reportAccess) return;
      const rawProformaRes = await db.execute(
        sql`SELECT * FROM customer_proformas WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL LIMIT 1`
      );
      const rawProformaRows = resultRows<ProformaRow>(rawProformaRes);
      if (!rawProformaRows.length) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));
      const pr = rawProformaRows[0];
      const proforma = proformaFromRow(pr);
      const rawLinesRes = await db.execute(sql`SELECT * FROM customer_proforma_lines WHERE proforma_id = ${id}`);
      const lines = resultRows<ProformaLineRow>(rawLinesRes).map((l) => ({
        id: l.id,
        proformaId: l.proforma_id,
        articleCode: l.article_code ?? "",
        productName: l.product_name ?? "",
        quantity: Number(l.quantity) || 0,
        pricePerBale: l.price_per_bale ?? "0",
        productionPricePerBale: l.production_price_per_bale ?? "0",
        priceFixed: l.price_fixed ?? false,
        pricingMode: l.pricing_mode ?? "per_bale",
        pricePerKg: l.price_per_kg ?? null,
        createdAt: l.created_at,
      }));
      const articleCodes = [...new Set(lines.map((l) => l.articleCode).filter(Boolean))];
      const catalogueProducts: { articleCode: string | null; weightPerBaleKg: string | null; name: string | null }[] =
        [];
      if (articleCodes.length > 0) {
        const baleProds = await db
          .select({
            articleCode: factoryBaleProducts.articleCode,
            weightPerBaleKg: factoryBaleProducts.weightPerBaleKg,
            name: factoryBaleProducts.name,
          })
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.companyId, companyId),
              inArray(factoryBaleProducts.articleCode, articleCodes as string[]),
              isNull(factoryBaleProducts.deletedAt)
            )
          );
        catalogueProducts.push(...baleProds);
      }
      const enrichedLines = withCatalogueDetails(lines, catalogueProducts);
      res.set("Cache-Control", "private, no-store");
      res.json({
        ...proforma,
        lines: enrichedLines.map((line) => maskProformaLine(line, reportAccess.visibility)),
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  registerProformaListRoute(app);

  app.put(
    "/api/factory/customer-proformas/:id",
    requireAuth,
    validateRequest(updateProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { params, body } = validatedInput(req, updateProformaInput);
        const { id } = params;
        const [existing] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
        if (!existing) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

        if (req.body.name && req.body.name !== existing.name) {
          const [duplicate] = await db
            .select({ id: customerProformas.id })
            .from(customerProformas)
            .where(
              and(
                eq(customerProformas.companyId, companyId),
                eq(customerProformas.customerId, existing.customerId),
                eq(customerProformas.name, req.body.name)
              )
            );
          if (duplicate) {
            return res.status(409).json({
              message: `A proforma named "${req.body.name}" already exists for this customer. Please choose a different name.`,
            });
          }
        }

        // Older proformas can be assigned a destination without editing prices.
        const updateFields: Partial<typeof customerProformas.$inferInsert> = {};
        if (req.body.name !== undefined) updateFields.name = String(req.body.name).trim();
        if (req.body.isActive !== undefined) updateFields.isActive = req.body.isActive === true;
        if (req.body.destination !== undefined) {
          const destination = normalizeProformaDestination(req.body.destination);
          if (!destination) return res.status(400).json({ message: "A valid destination is required" });
          updateFields.destination = destination;
        }
        const { updated, repriced } = await saveProforma({ id, companyId }, updateFields, body.lines);
        await repriceOpenLoadings(id, repriced);
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating customer proforma:", { error: error });
        res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/factory/customer-proformas/:id",
    requireAuth,
    validateRequest(deleteProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { id } = validatedInput(req, deleteProformaInput).params;

        const [proformaBefore] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
        if (proformaBefore) {
          const [custBefore] = await db
            .select({ id: customers.id, legalName: customers.legalName, deletedAt: customers.deletedAt })
            .from(customers)
            .where(eq(customers.id, proformaBefore.customerId));
          logger.info(
            `[PROFORMA DELETE] Deleting proforma id=${id} name="${proformaBefore.name}" customerId=${proformaBefore.customerId} customerName="${custBefore?.legalName}" customerDeletedAt=${custBefore?.deletedAt}`
          );
        }

        await db
          .update(customerProformas)
          .set({ isActive: false, deletedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
        await syncProformaReservations(db, companyId, id);
        await db
          .delete(proformaStockReservations)
          .where(and(eq(proformaStockReservations.companyId, companyId), eq(proformaStockReservations.proformaId, id)));
        const [deleted] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));

        if (!deleted) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

        if (proformaBefore) {
          const [custAfter] = await db
            .select({ id: customers.id, legalName: customers.legalName, deletedAt: customers.deletedAt })
            .from(customers)
            .where(eq(customers.id, proformaBefore.customerId));
          logger.info(
            `[PROFORMA DELETE] After deletion: customerId=${proformaBefore.customerId} customerName="${custAfter?.legalName}" customerDeletedAt=${custAfter?.deletedAt}`
          );
        }

        res.json({ message: "Proforma deleted" });
      } catch (error: unknown) {
        logger.error("Error deleting customer proforma:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

/** The header and its changed lines are saved together: all of it, or nothing. */
async function saveProforma(
  scope: { id: number; companyId: number },
  header: Partial<typeof customerProformas.$inferInsert>,
  lines: ProformaLineChanges | undefined
) {
  return db.transaction((tx) => saveProformaTx(tx, scope, header, lines));
}
export async function saveProformaTx(
  tx: DbTransaction,
  scope: { id: number; companyId: number },
  header: Partial<typeof customerProformas.$inferInsert>,
  lines: ProformaLineChanges | undefined
) {
  const [updated] = await tx
    .update(customerProformas)
    .set({ ...header, updatedAt: new Date() })
    .where(and(eq(customerProformas.id, scope.id), eq(customerProformas.companyId, scope.companyId)))
    .returning();
  const repriced = lines
    ? await saveProformaLineChanges(tx, scope, lines, await loadProformaPriceDefaults(tx, updated))
    : [];
  await syncProformaReservations(tx, scope.companyId, scope.id);
  return { updated, repriced };
}
