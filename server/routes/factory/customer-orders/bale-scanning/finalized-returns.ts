import { validBaleIds, selectionError } from "./finalizedReturnSelection";
import type { Express, Request, Response } from "express";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../../db";
import { logger } from "../../../../lib/logger";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import { toMoney } from "../../../../lib/money";
import { validateRequest } from "../../../../lib/validateRequest";
import {
  customerBalances,
  customerOrderBales,
  customerOrderBalesHistory,
  customerOrderBaleRemovals,
  customerOrders,
  factoryBales,
} from "@shared/schema";
import { recalculateOrderTotals } from "../../helpers/_helpers";
import {
  lockCustomerOrderTx,
  syncOrderTotalsTx,
} from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import {
  hasAnyPhysicalDispatchTx,
  hasLiveFinancialTripTx,
} from "../../../../services/factory/dispatchTripFinancialGuards";
import { reversePriorityAllocationForDeletedBaleTx } from "../priority-auto-allocation/priorityAutoAllocation";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { freezeCanonicalInvoiceDocument } from "../../../../services/invoice-document/factoryInvoiceDocumentService";
import { writeAuditEvent } from "../../../../services/audit/auditService";
import { registerFinalizedReturnReadRoutes, gate, company, id } from "./registerFinalizedReturnReadRoutes";
import { applyInput, ReturnBlocked, fail } from "./finalized-returns-helpers";
import { applyFinalizedReferenceCorrection } from "./finalized-reference-correction";
import { FactoryInvoiceRateRefusalError } from "../../../../services/accounting/perpetualInventory/factoryInvoice";
import { defined } from "@shared/defined";

/** A finalized sale is not repriced when its proforma's per-kg rate or mode changed after invoicing. */
async function assertPerKgRatesUnchangedTx(tx: DbTransaction, proformaId: number, oid: number) {
  const drift = await tx.execute(sql`
            SELECT EXISTS (
              SELECT 1 FROM customer_order_lines l
              LEFT JOIN customer_proforma_lines p
                ON p.proforma_id = ${proformaId}
               AND LOWER(p.article_code) = LOWER(l.article_code)
              WHERE l.order_id = ${oid}
                AND (l.pricing_mode = 'per_kg' OR COALESCE(p.pricing_mode,'per_bale') = 'per_kg')
                AND (
                  p.id IS NULL OR COALESCE(p.pricing_mode,'per_bale') <> l.pricing_mode
                  OR ABS(COALESCE(p.price_per_kg,0) - COALESCE(l.price_per_kg,0)) > 0.0000005
                )
            ) AS changed
          `);
  if (drift.rows[0]?.changed === true) {
    fail("The finalized per-kg rate changed after invoicing. Restore the original rate or use a credit note");
  }
}

export function registerFinalizedLoadingReturnRoutes(app: Express): void {
  registerFinalizedReturnReadRoutes(app);

  app.post(
    "/api/factory/finalized-sale-returns/apply",
    ...gate,
    validateRequest(applyInput),
    async (req: Request, res: Response) => {
      try {
        if (req.body.referenceCorrection) return res.json(await applyFinalizedReferenceCorrection(req));
        const cid = company(req),
          oid = id(req.body?.orderId);
        const raw: unknown = req.body?.baleIds;
        const reason = String(req.body?.reason ?? "").trim();

        if (!cid || !oid) return res.status(400).json({ message: "Select a finalized invoice" });
        if (!validBaleIds(raw)) return res.status(400).json({ message: "Select 1–200 valid physical bale references" });
        const expected = String(req.body?.expectedTotal ?? "").trim();

        const baleIds = raw.map(Number) as number[];
        const refusal = selectionError(req, baleIds, reason, expected);
        if (refusal !== null) return res.status(400).json({ message: refusal });

        const applied = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${cid})`);
          const lockOrder = async () => {
            const order = await lockCustomerOrderTx(tx, cid, oid);
            if (!order || order.deletedAt || order.status !== "FINALIZED" || !order.invoiceNumber)
              fail("This invoice is no longer finalized");
            if (!(order.previousStatus === "LOADING" || order.loadingStartedAt || order.loadingFinalizedAt))
              fail("This page is for finalized container loadings only");
            if (
              order.dispatchBatchId ||
              (await hasAnyPhysicalDispatchTx(tx, cid, oid)) ||
              (await hasLiveFinancialTripTx(tx, cid, oid))
            )
              fail("Dispatch-trip financial postings cannot be rewritten through ordinary invoice returns");
            return order;
          };
          const order = await lockOrder();
          const original = toMoney(order.grandTotal).toDecimalPlaces(2);
          if (!original.eq(toMoney(expected))) fail("Invoice total changed. Refresh the invoice");

          // Only an unallocated SALE row is safe to reprice without altering
          // separately settled customer payments and cash vouchers.
          const balances = await tx
            .select()
            .from(customerBalances)
            .where(
              and(
                eq(customerBalances.companyId, cid),
                eq(customerBalances.referenceType, "INVOICE"),
                eq(customerBalances.referenceId, oid)
              )
            )
            .for("update");
          const checkBalances = () => {
            if (balances.length !== 1 || balances[0].transactionType !== "SALE")
              fail("Invoice has payment/settlement history; review credit allocation before returning");
            if (
              !toMoney(balances[0].debitAmount).eq(original) ||
              !toMoney(balances[0].balance).eq(original) ||
              !toMoney(balances[0].creditAmount).isZero()
            ) {
              fail("Invoice balance was already adjusted or allocated. Reconcile customer payments before returning");
            }
          };
          checkBalances();

          // The shared totals calculator reads the *current* supplier/customer
          // proforma for per-kg pricing. Do not retroactively reprice an already
          // finalized sale if the proforma's rate or mode changed since invoicing.
          if (order.proformaIdUsed) {
            await assertPerKgRatesUnchangedTx(tx, order.proformaIdUsed, oid);
          }

          const assignments = await tx
            .select()
            .from(customerOrderBales)
            .where(and(eq(customerOrderBales.orderId, oid), inArray(customerOrderBales.baleId, baleIds)))
            .for("update");
          if (assignments.length !== baleIds.length)
            fail("A selected bale is no longer linked to the original finalized invoice");
          const physical = await tx
            .select()
            .from(factoryBales)
            .where(and(eq(factoryBales.companyId, cid), inArray(factoryBales.id, baleIds)))
            .for("update");
          if (physical.length !== baleIds.length) fail("Physical bale not found");
          const byId = new Map(physical.map((b) => [b.id, b]));
          const duplicate = await tx.execute(sql`
          SELECT 1 FROM factory_finalized_sale_returns WHERE company_id=${cid} AND order_id=${oid}
           AND bale_id IN (${sql.join(
             baleIds.map((x) => sql`${x}`),
             sql`,`
           )}) LIMIT 1
        `);
          if (duplicate.rows.length) fail("Selected bale already has a recorded return");
          const other = await tx.execute(sql`
          SELECT 1 FROM customer_order_bales WHERE order_id<>${oid}
            AND bale_id IN (${sql.join(
              baleIds.map((x) => sql`${x}`),
              sql`,`
            )}) LIMIT 1
        `);
          if (other.rows.length) fail("Bale is also assigned to a different loading");
          const validateAssignments = async () => {
            const applyReturns = () => {
              for (const a of assignments) {
                const b = byId.get(a.baleId);
                if (!b) throw new ReturnBlocked("Bale " + a.baleReference + " is missing");
                if (b.deletedAt || !["SOLD", "IN_STOCK"].includes(b.status))
                  fail("Bale " + a.baleReference + " has an incompatible stock status");
                if (b.erpLocationId !== a.locationId)
                  fail("Bale " + a.baleReference + " moved locations; reconcile stock before return");
              }
            };
            applyReturns();
            // Keep original scan evidence before removing the active sale link.
            for (const a of assignments) {
              await tx.insert(customerOrderBalesHistory).values({
                originalId: a.id,
                orderId: oid,
                baleId: a.baleId,
                baleReference: a.baleReference,
                locationId: a.locationId,
                weight: a.weight,
                articleCode: a.articleCode,
                baleName: a.baleName,
                priceUsed: a.priceUsed,
                scannedBy: a.scannedBy,
              });
            }
            await tx
              .delete(customerOrderBales)
              .where(and(eq(customerOrderBales.orderId, oid), inArray(customerOrderBales.baleId, baleIds)));
            await tx
              .update(factoryBales)
              .set({ status: "IN_STOCK", updatedAt: new Date() })
              .where(
                and(eq(factoryBales.companyId, cid), inArray(factoryBales.id, baleIds), eq(factoryBales.status, "SOLD"))
              );
            for (const a of assignments) {
              await tx.insert(customerOrderBaleRemovals).values({
                orderId: oid,
                baleId: a.baleId,
                referenceNumber: a.baleReference,
                articleCode: a.articleCode,
                productName: a.baleName,
                weightKg: a.weight,
                removedByUserId: req.session.userId == null ? null : String(req.session.userId),
                removedByUsername: req.session.username ?? null,
              });
              await reversePriorityAllocationForDeletedBaleTx(tx, {
                companyId: cid,
                baleId: a.baleId,
                detachedOrderId: oid,
                actor: String(req.session.username || req.session.userId || "admin"),
                actorId: req.session.userId == null ? null : String(req.session.userId),
                reason: "Returned bale from finalized customer invoice",
              });
            }
          };
          await validateAssignments();
          await recalculateOrderTotals(tx, oid);
          await syncOrderTotalsTx(tx, cid, oid);
          const [updated] = await tx
            .select()
            .from(customerOrders)
            .where(and(eq(customerOrders.companyId, cid), eq(customerOrders.id, oid)));
          if (!updated) fail("Invoice disappeared during correction");
          const revised = toMoney(updated.grandTotal).toDecimalPlaces(2);
          if (revised.gt(original)) fail("A return unexpectedly increased the invoice value");
          const batch = randomUUID();
          for (const a of assignments) {
            const b = defined(byId.get(a.baleId), "validated return bale");
            await tx.execute(sql`
            INSERT INTO factory_finalized_sale_returns
            (return_batch,company_id,order_id,customer_id,invoice_number,container_number,
             bale_id,bale_reference,article_code,product_name,weight_kg,sale_price,cost_usd,
             original_total,revised_total,reason,returned_by)
            VALUES (${batch},${cid},${oid},${order.customerId},${order.invoiceNumber},
              ${order.containerNumber},${a.baleId},${a.baleReference},${a.articleCode},
              ${a.baleName},${a.weight},${a.priceUsed},${b.totalCost},
              ${original.toFixed(2)},${revised.toFixed(2)},${reason},
              ${req.session.username || String(req.session.userId || "admin")})
          `);
          }
          await writeAuditEvent(
            {
              userId: req.session.userId ?? undefined,
              username: req.session.username ?? undefined,
              companyId: cid,
              action: "update",
              tableName: "factory_finalized_sale_returns",
              recordId: oid,
              recordIdentifier: "Invoice " + order.invoiceNumber,
              changes: {
                returnBatch: { old: null, new: batch },
                baleReferences: { old: null, new: assignments.map((a) => a.baleReference) },
                total: { old: original.toFixed(2), new: revised.toFixed(2) },
              },
            },
            tx
          );
          return {
            returnBatch: batch,
            orderId: oid,
            invoiceNumber: order.invoiceNumber,
            quantity: assignments.length,
            originalTotal: original.toFixed(2),
            revisedTotal: revised.toFixed(2),
            customerCredit: original.minus(revised).toFixed(2),
          };
        });
        let snapshotUpdated = false;
        try {
          snapshotUpdated = !!(await freezeCanonicalInvoiceDocument(oid, cid, true));
        } catch (error) {
          logger.error("Return posted but invoice snapshot refresh failed", { error, oid, cid });
        }
        return res.json({
          ...applied,
          snapshotUpdated,
          warning: snapshotUpdated
            ? null
            : "Return posted to stock and accounting, but invoice print snapshot needs repair.",
        });
      } catch (error) {
        const reportReturnFailure = () => {
          if (error instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(error.body);
          if (error instanceof ReturnBlocked) return res.status(409).json({ message: error.message });
          const closed = closedPeriodErrorResponse(error);
          if (closed) return res.status(closed.status).json(closed.body);
          logger.error("Finalized customer loading return failed", { error });
          return sendHttpError(res, error);
        };
        return reportReturnFailure();
      }
    }
  );
}
