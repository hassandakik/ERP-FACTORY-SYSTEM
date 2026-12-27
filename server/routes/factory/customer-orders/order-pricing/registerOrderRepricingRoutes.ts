// Extracted from ./registerOrderPricingRoutes.ts
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import type { Express, Request, Response } from "express";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { applyProformaPricesInput, repairPerKgPricesInput } from "./registerOrderPricingRoutesSchemas";
import { recalculateOrderTotals } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { customerOrderBales, customerOrders, customerProformaLines, customerProformas } from "@shared/schema";
import { and, eq, sql, isNull } from "drizzle-orm";
import { loadProformaPriceDefaults } from "../../../../services/factory/customer-proformas/proformaPriceDefaults";
import { normalizeFactoryPriceCode } from "@shared/factoryPriceFallback";
import { resultRows } from "../../../../lib/queryResult";
import { moneyString, toMoney } from "../../../../lib/money";
import { lockCustomerOrderTx } from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import {
  PricingHttpError,
  changedPrice,
  orderIdOf,
  orderWithDetails,
  pricingErrorResponse,
  repriceOrderTx,
  type PriceUpdate,
} from "./repriceOrderTx";
import { apiError } from "@shared/i18n/serverMessages";
import { defined } from "@shared/defined";
import { loadRepriced, registerArticleRepricing } from "./registerArticleRepricing";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

export function registerOrderRepricingRoutes(app: Express) {
  // Apply a specific proforma's prices to all bales in an order (by articleCode match)
  app.post(
    "/api/factory/customer-orders/:id/apply-proforma-prices",
    requireAuth,
    validateRequest(applyProformaPricesInput),
    async (req: Request, res: Response) => {
      try {
        const ids = orderIdOf(req, res);
        if (!ids) return;
        const { companyId, orderId } = ids;
        const { proformaId, source } = req.body;
        if (source === "saved-agreed") {
          if (proformaId != null) return res.status(400).json({ message: "Choose one price source" });
          let retainedPerKg = 0;
          let unmatched = 0;
          const repriced = await db.transaction((tx) =>
            repriceOrderTx(
              tx,
              companyId,
              orderId,
              (order) =>
                ["LOADING", "PENDING_VERIFICATION", "VERIFIED"].includes(order.status)
                  ? null
                  : "Saved agreed prices can only be applied before finalization",
              async (order, orderBales) => {
                // Resolve the destination from the stored order (or its own linked proforma).
                let destination = order.destination?.trim();
                const perKg = new Set<string>();
                if (order.proformaIdUsed) {
                  const [linked] = await tx
                    .select()
                    .from(customerProformas)
                    .where(
                      and(
                        eq(customerProformas.id, order.proformaIdUsed),
                        eq(customerProformas.companyId, companyId),
                        eq(customerProformas.customerId, order.customerId),
                        isNull(customerProformas.deletedAt)
                      )
                    );
                  if (linked) {
                    destination ||= linked.destination?.trim();
                    const lines = await tx
                      .select()
                      .from(customerProformaLines)
                      .where(eq(customerProformaLines.proformaId, linked.id));
                    for (const line of lines) {
                      if (line.pricingMode === "per_kg" && toMoney(line.pricePerKg).greaterThan(0)) {
                        perKg.add(normalizeFactoryPriceCode(line.articleCode));
                      }
                    }
                    // Container-only additions use per-bale pricing, not master per-kg rates.
                    const extras = resultRows<{ article_code: string }>(
                      await tx.execute(sql`
                      SELECT article_code FROM customer_order_extra_expected_lines WHERE order_id = ${orderId}
                    `)
                    );
                    for (const extra of extras) perKg.delete(normalizeFactoryPriceCode(extra.article_code));
                  }
                }
                if (!destination)
                  throw new PricingHttpError(400, "Save a destination for this loading before applying agreed prices");
                const defaults = await loadProformaPriceDefaults(tx, {
                  companyId,
                  customerId: order.customerId,
                  destination,
                });
                const updates: PriceUpdate[] = [];

                applyAgreedPrices();
                return updates;

                function applyAgreedPrices() {
                  for (const bale of orderBales) {
                    const code = normalizeFactoryPriceCode(bale.articleCode);
                    const agreed = defaults.get(code)?.agreedPrice;
                    const raw = agreed == null || agreed === "" ? null : String(agreed);
                    if (!raw) {
                      unmatched++;
                      continue;
                    }
                    // Recalculation treats linked per-kg proforma rates as authoritative.
                    // Never store a conflicting per-bale price or modify the shared proforma.
                    if (perKg.has(code)) {
                      retainedPerKg++;
                      continue;
                    }
                    const price = changedPrice(raw, bale.priceUsed);
                    if (price) updates.push({ baleRowId: bale.id, price });
                  }
                }
              }
            )
          );
          return res.json({ ...(await orderWithDetails(orderId, repriced, req.session)), retainedPerKg, unmatched });
        }
        if (!proformaId) return res.status(400).json({ message: "proformaId is required" });

        const [orderPreview] = await db
          .select({ status: customerOrders.status })
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!orderPreview) return res.status(404).json({ message: "Order not found" });
        if (orderPreview.status === "CANCELLED")
          return res.status(400).json({ message: "Cannot reprice a cancelled order" });

        // Validate proforma belongs to this company
        const [proforma] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, proformaId), eq(customerProformas.companyId, companyId)));
        if (!proforma) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

        const proformaLines = await db
          .select()
          .from(customerProformaLines)
          .where(eq(customerProformaLines.proformaId, proformaId));

        if (proformaLines.length === 0)
          return res.status(400).json({ message: "Selected proforma has no price lines" });

        // Build articleCode → price map from proforma
        const priceMap = new Map<string, string>();
        for (const pl of proformaLines) {
          if (pl.articleCode && pl.pricePerBale != null) {
            priceMap.set(pl.articleCode.toLowerCase().trim(), pl.pricePerBale);
          }
        }

        const repriced = await loadRepriced(companyId, orderId, priceMap);

        res.json(await orderWithDetails(orderId, repriced, req.session));
      } catch (error: unknown) {
        pricingErrorResponse(res, error, "Error applying proforma prices:");
      }
    }
  );

  registerArticleRepricing(app);

  app.post(
    "/api/factory/repair-perkg-prices",
    requireAuth,
    validateRequest(repairPerKgPricesInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        // Find all LOADING / PENDING_VERIFICATION orders that have a proforma
        const ordersToScan = await db
          .select({ id: customerOrders.id, proformaIdUsed: customerOrders.proformaIdUsed })
          .from(customerOrders)
          .where(
            and(
              eq(customerOrders.companyId, companyId),
              sql`${customerOrders.status} IN ('LOADING', 'PENDING_VERIFICATION')`,
              sql`${customerOrders.proformaIdUsed} IS NOT NULL`
            )
          );

        let ordersScanned = 0;
        let balesRepaired = 0;
        const changedOrderIds: number[] = [];
        const errors: string[] = [];

        for (const order of ordersToScan) {
          ordersScanned++;
          try {
            // Fetch all proforma lines for this order's proforma that use per_kg
            const proformaPerKgLines = await db
              .select({
                articleCode: customerProformaLines.articleCode,
                pricingMode: customerProformaLines.pricingMode,
                pricePerKg: customerProformaLines.pricePerKg,
              })
              .from(customerProformaLines)
              .where(
                and(
                  eq(customerProformaLines.proformaId, defined(order.proformaIdUsed, "order proforma id")),
                  sql`${customerProformaLines.pricingMode} = 'per_kg'`,
                  sql`${customerProformaLines.pricePerKg} IS NOT NULL AND ${customerProformaLines.pricePerKg}::numeric > 0`
                )
              );

            if (proformaPerKgLines.length === 0) continue;

            const perKgMap = new Map<string, ReturnType<typeof toMoney>>();

            indexWeightPrices();

            // These orders are not finalized (LOADING / PENDING_VERIFICATION): no
            // invoice journal or customer balance moves; the order row is locked.
            const repaired = await db.transaction(async (tx) => {
              const locked = await lockCustomerOrderTx(tx, companyId, order.id);
              if (!locked) return 0;
              // Find all bales in this order that match a per_kg article and have priceUsed = 0
              const bales = await tx
                .select({
                  id: customerOrderBales.id,
                  articleCode: customerOrderBales.articleCode,
                  weight: customerOrderBales.weight,
                  priceUsed: customerOrderBales.priceUsed,
                })
                .from(customerOrderBales)
                .where(eq(customerOrderBales.orderId, order.id));

              let count = 0;
              for (const bale of bales) {
                const key = (bale.articleCode || "").toLowerCase();
                const pkgRate = perKgMap.get(key);
                if (!pkgRate || pkgRate.isZero()) continue;
                if (!toMoney(String(bale.priceUsed || "0")).isZero()) continue; // already repaired — skip (idempotent)
                // Exact: 0.5 kg at 4.35 is 2.18; the float product gave 2.17.
                const newPrice = moneyString(toMoney(String(bale.weight || "0")).times(pkgRate));
                await tx
                  .update(customerOrderBales)
                  .set({ priceUsed: newPrice })
                  .where(eq(customerOrderBales.id, bale.id));
                count++;
              }
              if (count > 0) await recalculateOrderTotals(tx, order.id);
              return count;
            });

            if (repaired > 0) {
              balesRepaired += repaired;
              changedOrderIds.push(order.id);
            }

            function indexWeightPrices() {
              for (const pl of proformaPerKgLines) {
                if (pl.articleCode && pl.pricePerKg) {
                  perKgMap.set(pl.articleCode.toLowerCase(), toMoney(String(pl.pricePerKg)));
                }
              }
            }
          } catch (err: unknown) {
            errors.push(`Order ${order.id}: ${getErrorMessage(err)}`);
          }
        }

        res.json({ ordersScanned, balesRepaired, changedOrderIds, errors });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
