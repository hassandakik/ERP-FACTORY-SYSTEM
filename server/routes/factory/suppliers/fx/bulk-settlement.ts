/**
 * supplierFxRoutes: SupplierBulkFxSettlement endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { getClientDate } from "../../../../lib/dateUtils";
import { writeDaybookEntry } from "../../_helpers";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { factorySupplierFxTransfers, factoryFxAllocations } from "@shared/schema";
import { MoneyDecimal, toMoney } from "../../../../lib/money";
import { postSupplierFxTransferJournalTx } from "../../../../services/factory/supplierFxTransferJournal";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import {
  handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1,
  ZERO,
} from "./handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1";
import {
  handlePostFactorySuppliersBrokerIdBulkFxSettlementStep2,
  TOLERANCE,
} from "./handlePostFactorySuppliersBrokerIdBulkFxSettlementStep2";

// The handler keeps its own required-field and amount checks; amounts are
// read with parseMoneyInput (string or number). parseId() checks the id.
const bulkFxSettlementInput = {
  params: z.strictObject({ brokerId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    fromCurrencyCode: z.string().nullable().optional(),
    totalAmount: z.union([z.string(), z.number()]).nullable().optional(),
    fxRateToUsd: z.union([z.string(), z.number()]).nullable().optional(),
    date: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    order: z.string().nullable().optional(),
    dryRun: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerSupplierBulkFxSettlementRoutes(app: Express) {
  // ── Bulk FX Settlement for Broker ────────────────────────────────────────
  // POST /api/factory/suppliers/:brokerId/bulk-fx-settlement
  // Distributes a total foreign-currency amount across all linked suppliers of
  // a broker, creating individual FX transfer records for each, capped at each
  // supplier's outstanding balance.
  app.post(
    "/api/factory/suppliers/:brokerId/bulk-fx-settlement",
    requireAuth,
    validateRequest(bulkFxSettlementInput),
    async (req: Request, res: Response) => {
      try {
        const step1Result = await handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1(req, res);
        if (step1Result.done) return step1Result.value;
        const {
          companyId,
          brokerId,
          fromCurrencyCode,
          date,
          notes,
          order,
          dryRun,
          total,
          fxRate,
          broker,
          linkedSuppliers,
          allContainers,
          paymentsBySupplier,
          fxOutBySupplier,
        } = step1Result;

        const step2Result = await handlePostFactorySuppliersBrokerIdBulkFxSettlementStep2(
          {
            allContainers,
            companyId,
            linkedSuppliers,
            fromCurrencyCode,
            paymentsBySupplier,
            fxOutBySupplier,
            order,
            total,
            fxRate,
          },
          res
        );
        if (step2Result.done) return step2Result.value;
        const { prevAllocByContainer, allocations } = step2Result;
        let { rem } = step2Result;

        // Any remaining after all suppliers are filled goes to the last supplier as an overpayment
        // (creates a CR balance — the supplier owes the company that amount back)
        if (rem.greaterThan(TOLERANCE)) {
          const last = allocations[allocations.length - 1];
          last.overpayment = rem;
          last.allocated = last.allocated.plus(rem);
          last.toAmountUsd = last.toAmountUsd.plus(rem.times(fxRate));
          rem = ZERO;
        }

        // Dry-run: return preview without saving
        if (dryRun) {
          const totalAllocated = allocations.reduce((s, a) => s.plus(a.allocated), ZERO);
          const totalUsd = allocations.reduce((s, a) => s.plus(a.toAmountUsd), ZERO);
          return res.json({
            dryRun: true,
            totalRequested: total.toFixed(4),
            totalAllocated: totalAllocated.toFixed(4),
            remaining: total.minus(totalAllocated).toFixed(4),
            totalUsd: totalUsd.toFixed(4),
            transfers: allocations.map((a) => ({
              supplierId: a.supplierId,
              supplierName: a.name,
              allocated: a.allocated.toFixed(4),
              toAmountUsd: a.toAmountUsd.toFixed(4),
              overpayment: a.overpayment.toFixed(4),
            })),
          });
        }

        // Create FX transfers and allocation rows in a transaction
        const settlementDate = date || getClientDate(req);
        const results = await db.transaction(async (tx) => {
          const created = [];
          for (const alloc of allocations) {
            const [fxTransfer] = await tx
              .insert(factorySupplierFxTransfers)
              .values({
                companyId,
                fromSupplierId: alloc.supplierId,
                toSupplierId: brokerId,
                fromCurrencyCode,
                fromAmount: alloc.allocated.toFixed(4),
                fxRateToUsd: fxRate.toFixed(),
                toAmountUsd: alloc.toAmountUsd.toFixed(4),
                date: settlementDate,
                notes: notes || null,
                sourceType: "supplier",
              })
              .returning();
            // Bulk settlement uses the same atomic source→voucher path as a
            // single transfer: partial failure rolls back ALL created transfers.
            await postSupplierFxTransferJournalTx(tx, fxTransfer);
            await writeDaybookEntry(tx, {
              companyId,
              txDate: settlementDate,
              txType: "SUPPLIER_FX_TRANSFER",
              referenceId: fxTransfer.id,
              referenceTable: "factory_supplier_fx_transfers",
              description: `FX Transfer: ${alloc.name} ${fromCurrencyCode} ${alloc.allocated.toFixed(2)} → ${broker.name} USD ${alloc.toAmountUsd.toFixed(2)}`,
              amountCurrency: alloc.allocated.toNumber(),
              amountUsd: alloc.toAmountUsd.toNumber(),
              currencyCode: fromCurrencyCode,
            });

            // Container-level allocations (oldest-first within each supplier)
            const sortedCont = [...alloc.containers].sort((a, b) =>
              order === "newest"
                ? new Date(b.arrivalDate || b.createdAt).getTime() - new Date(a.arrivalDate || a.createdAt).getTime()
                : new Date(a.arrivalDate || a.createdAt).getTime() - new Date(b.arrivalDate || b.createdAt).getTime()
            );
            let allocRem = alloc.allocated;
            const allocRows = [];
            for (const c of sortedCont) {
              if (allocRem.lessThanOrEqualTo(TOLERANCE)) break;
              const val = toMoney(c.actualReceivedKg || c.totalKg)
                .times(toMoney(c.ratePerKg))
                .plus(toMoney(c.freight));
              const used = prevAllocByContainer.get(c.id) ?? ZERO;
              const avail = MoneyDecimal.max(ZERO, val.minus(used));
              if (avail.lessThanOrEqualTo(TOLERANCE)) continue;
              const toAlloc2 = MoneyDecimal.min(allocRem, avail);
              allocRows.push({
                companyId,
                fxTransferId: fxTransfer.id,
                containerId: c.id,
                sourceType: "supplier",
                allocatedAmount: toAlloc2.toFixed(4),
                currencyCode: fromCurrencyCode,
              });
              allocRem = allocRem.minus(toAlloc2);
            }
            if (allocRows.length > 0) await tx.insert(factoryFxAllocations).values(allocRows);

            created.push({
              id: fxTransfer.id,
              supplierId: alloc.supplierId,
              supplierName: alloc.name,
              allocated: alloc.allocated.toFixed(4),
              toAmountUsd: alloc.toAmountUsd.toFixed(4),
            });
          }
          return created;
        });

        res.json({
          success: true,
          totalRequested: total.toFixed(4),
          totalAllocated: total.minus(rem).toFixed(4),
          remaining: rem.toFixed(4),
          transfers: results,
        });
      } catch (error: unknown) {
        logger.error("Bulk FX settlement error:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ───────────────────────────────────────────────
  // 1b. Factory Suppliers - Balances & Statement
  // ───────────────────────────────────────────────

  // Get outstanding balance for a single factory supplier (used by voucher payment balance display)
  // Uses the SAME logic as computeStats in with-balances (including freight, FX transfers,
  // voucher-based payments, and broker aggregation across linked suppliers).
}
