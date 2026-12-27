import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { sql, eq, and, isNull } from "drizzle-orm";
import { ledgerAccounts, bankAccounts, stockItemCodeAliases } from "@shared/schema";
import { adjustSpInventoryAtomic, respondToSpInventoryIntegrityError } from "../../services/sp/spInventoryIntegrity";
import Decimal from "decimal.js";
import { sumMoney, toMoney } from "../../lib/money";
import { requireCreateOnlyVerifiedCreate } from "../../services/security/createOnlyVerifiedCreates";
import { validateRequest } from "../../lib/validateRequest";
import { registerSpSalesListRoutes } from "./registerSpSalesListRoutes";
import { validateSpSaleRequest } from "./validateSpSaleRequest";
import { resolveSpSalePayableAccount } from "./resolveSpSalePayableAccount";
import { recordSpSale, type SpSalePostedLine } from "./recordSpSale";
import { registerSpStockRoutes } from "./registerSpStockRoutes";
import { createSpSaleInput, num, lockFifoLotsTx } from "../../services/sp/spSaleLots";

// ── Sales + Stock Movements ───────────────────────────────────────────────────

export function registerSpSalesRoutes(app: Express) {
  registerSpSalesListRoutes(app);

  // Create Only may add a new SP sale dated today (createOnlyVerifiedCreates.ts).
  const createOnlySpSale = requireCreateOnlyVerifiedCreate("spSales");
  app.post(
    "/api/sp/sales",
    requireAuth,
    createOnlySpSale,
    validateRequest(createSpSaleInput),
    async (req: Request, res: Response) => {
      try {
        const spSaleRequestResult = await validateSpSaleRequest(req, res);
        if (spSaleRequestResult.done) return spSaleRequestResult.value;
        const { companyId, saleDate, customerName, saleLines, notes, resolvedAccountId, resolvedAccountType } =
          spSaleRequestResult;

        // Validate the settlement account belongs to this company, and is the
        // right kind of account for the selected type.
        let settlementBankAccountId: number | null = null;
        let settlementLedgerAccountId: number | null = null;
        if (resolvedAccountType === "cash") {
          const [cashLedger] = await db
            .select({ id: ledgerAccounts.id, accountType: ledgerAccounts.accountType })
            .from(ledgerAccounts)
            .where(
              and(
                eq(ledgerAccounts.id, parseInt(resolvedAccountId)),
                eq(ledgerAccounts.companyId, companyId),
                isNull(ledgerAccounts.deletedAt)
              )
            )
            .limit(1);
          if (!cashLedger || cashLedger.accountType !== "Cash") {
            return res.status(400).json({ message: "Invalid cash account — account not found for this company" });
          }
          settlementLedgerAccountId = cashLedger.id;
        } else {
          const [ba] = await db
            .select({ id: bankAccounts.id, companyId: bankAccounts.companyId })
            .from(bankAccounts)
            .where(and(eq(bankAccounts.id, parseInt(resolvedAccountId)), eq(bankAccounts.companyId, companyId)))
            .limit(1);
          if (!ba) {
            return res.status(400).json({ message: "Invalid bank account — account not found for this company" });
          }
          settlementBankAccountId = ba.id;
        }

        const spSalePayableAccountResult = await resolveSpSalePayableAccount({ companyId }, res);
        if (spSalePayableAccountResult.done) return spSalePayableAccountResult.value;
        const { payableAcct } = spSalePayableAccountResult;

        const result = await db.transaction(async (tx) => {
          // Phase 22 (C), PE13: exact Decimal money (was parseFloat arithmetic).
          let totalSalePrice = toMoney(0);
          let totalBaseCost = toMoney(0);
          let totalFinalCost = toMoney(0);
          const postedLines: SpSalePostedLine[] = [];

          for (const sl of saleLines) {
            const qtySold = num(sl.qtySold);
            const salePrice = num(sl.salePricePerUnit);
            if (qtySold.lessThanOrEqualTo(0)) continue;

            const articleCode = sl.articleCode ? String(sl.articleCode).trim() : null;
            const resolveStockItem = async () => {
              let stockItemId = sl.stockItemId ? parseInt(sl.stockItemId) : null;

              if (!articleCode && !stockItemId) throw new Error("Each sale line needs articleCode or stockItemId");

              // ── Alias resolution: articleCode → stockItemId ───────────────────
              if (!stockItemId && articleCode) {
                const aliasRows = await tx
                  .select()
                  .from(stockItemCodeAliases)
                  .where(
                    and(eq(stockItemCodeAliases.companyId, companyId), eq(stockItemCodeAliases.aliasCode, articleCode))
                  );
                if (aliasRows.length > 0) stockItemId = aliasRows[0].stockItemId;
              }
              return stockItemId;
            };
            const stockItemId = await resolveStockItem();

            const lots = await lockFifoLotsTx(tx, stockItemId, companyId, articleCode);
            const totalAvail = sumMoney(lots.map((l) => num(l.qty_remaining)));
            if (qtySold.greaterThan(totalAvail.plus("0.0001"))) {
              throw new Error(
                `Insufficient stock for ${articleCode || `item #${stockItemId}`}: available ${totalAvail.toFixed(4)}, requested ${qtySold.toFixed()}`
              );
            }

            let qtyLeft = qtySold;
            const allocateLots = async () => {
              for (const lot of lots) {
                if (qtyLeft.lessThanOrEqualTo("0.0001")) break;
                const lotRemaining = num(lot.qty_remaining);
                const qtyFromLot = Decimal.min(qtyLeft, lotRemaining);
                qtyLeft = qtyLeft.minus(qtyFromLot);
                const baseUC = num(lot.base_unit_cost_usd);
                const landedUC = num(lot.landed_unit_cost_usd);
                const finalUC = num(lot.final_unit_cost_usd);
                const saleTotal = qtyFromLot.times(salePrice);
                const baseTotal = qtyFromLot.times(baseUC);
                const finalTotal = qtyFromLot.times(finalUC);

                totalSalePrice = totalSalePrice.plus(saleTotal);
                totalBaseCost = totalBaseCost.plus(baseTotal);
                totalFinalCost = totalFinalCost.plus(finalTotal);

                await tx.execute(
                  sql`UPDATE sp_stock_movements SET qty_remaining = ${lotRemaining.minus(qtyFromLot).toFixed()} WHERE id = ${lot.id}`
                );

                await adjustSpInventoryAtomic(tx, {
                  companyId,
                  locationId: lot.location_id,
                  stockItemId: lot.stock_item_id,
                  deltaQty: qtyFromLot.negated().toNumber(),
                  context: `SP sale ${articleCode || `item #${stockItemId}`} from lot #${lot.id}`,
                  sourceVoucherType: "SP_SALE",
                });

                postedLines.push({
                  movementId: lot.id,
                  articleCode: lot.article_code,
                  description: lot.description || null,
                  stockItemId: lot.stock_item_id || null,
                  qtySold: qtyFromLot.toNumber(),
                  salePricePerUnit: salePrice.toNumber(),
                  baseUnitCostUsd: baseUC.toNumber(),
                  landedUnitCostUsd: landedUC.toNumber(),
                  finalUnitCostUsd: finalUC.toNumber(),
                  saleTotal: saleTotal.toNumber(),
                  baseTotal: baseTotal.toNumber(),
                  finalTotal: finalTotal.toNumber(),
                });
              }
            };
            await allocateLots();
          }

          return await recordSpSale(
            { companyId, saleDate, customerName, notes, payableAcct },
            postedLines,
            totalSalePrice,
            totalFinalCost,
            tx,
            totalBaseCost,
            settlementBankAccountId,
            settlementLedgerAccountId
          );
        });

        res.json(result);
      } catch (error: unknown) {
        if (respondToSpInventoryIntegrityError(res, error)) return;
        sendHttpError(res, error);
      }
    }
  );

  // ── Stock Movements ───────────────────────────────────────────────────────

  return registerSpStockRoutes(app);
}
