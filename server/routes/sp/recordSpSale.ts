// Extracted from ./spSalesRoutes.ts
import { eq } from "drizzle-orm";
import { spSales, spSaleLines } from "@shared/schema";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../services/sp/spReleasePolicy";
import Decimal from "decimal.js";
import { postFactoryVoucherTx } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import type { DbTransaction } from "../../db";
import type { validateSpSaleRequest } from "./validateSpSaleRequest";
import type { resolveSpSalePayableAccount } from "./resolveSpSalePayableAccount";

export type SpSalePostedLine = {
  movementId: number;
  articleCode: string;
  description: string | null;
  stockItemId: number | null;
  qtySold: number;
  salePricePerUnit: number;
  baseUnitCostUsd: number;
  landedUnitCostUsd: number;
  finalUnitCostUsd: number;
  saleTotal: number;
  baseTotal: number;
  finalTotal: number;
};

export async function recordSpSale(
  {
    companyId,
    saleDate,
    customerName,
    notes,
    payableAcct,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateSpSaleRequest>>, { done: false }>,
    "companyId" | "saleDate" | "customerName" | "notes"
  > &
    Pick<Extract<Awaited<ReturnType<typeof resolveSpSalePayableAccount>>, { done: false }>, "payableAcct">,
  postedLines: SpSalePostedLine[],
  totalSalePrice: Decimal,
  totalFinalCost: Decimal,
  tx: DbTransaction,
  totalBaseCost: Decimal,
  settlementBankAccountId: number | null,
  settlementLedgerAccountId: number | null
) {
  if (postedLines.length === 0) throw new Error("No valid sale lines");

  const grossProfit = totalSalePrice.minus(totalFinalCost);

  const [sale] = await tx
    .insert(spSales)
    .values({
      companyId,
      saleDate,
      customerName,
      totalSalePriceUsd: totalSalePrice.toFixed(),
      totalBaseCostUsd: totalBaseCost.toFixed(),
      totalFinalCostUsd: totalFinalCost.toFixed(),
      grossProfitUsd: grossProfit.toFixed(),
      status: "posted",
      notes: notes || null,
    })
    .returning();

  // A settlement account is mandatory (validated above): Dr the bank or the
  // Cash-type ledger account / Cr Supplier Cash Payable, the selling price
  // collected (cents). Supplier Partner sale voucher posts ONLY the customer
  // cash collected — never Bank+COGS; COGS/profit/stock value are derived
  // from sp_stock_movements and spSaleLines.finalUnitCostUsd. Phase 22 (C):
  // through the engine with the sale's identity; SP-SALE- family number kept
  // with the posting generation (was Date.now()).
  const saleAmount = totalSalePrice.toDecimalPlaces(2);
  const { voucher } = await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: (generation) => `SP-SALE-${sale.id}-${generation}`,
    voucherDate: saleDate,
    description: `Sale — ${customerName}`,
    currency: SP_RELEASE_CURRENCY,
    fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
    sourceModule: "SP",
    source: { sourceType: "sp-sale", sourceId: `${companyId}:${sale.id}`, phase: "voucher" },
    lines: [
      {
        bankAccountId: settlementBankAccountId,
        ledgerAccountId: settlementLedgerAccountId,
        debit: saleAmount,
        narration: `Sale receipts — ${customerName}`,
      },
      {
        ledgerAccountId: payableAcct.id,
        credit: saleAmount,
        narration: `Supplier Cash Payable — ${customerName}`,
      },
    ],
  });

  await tx.insert(spSaleLines).values(
    postedLines.map((pl) => ({
      saleId: sale.id,
      companyId,
      movementId: pl.movementId,
      articleCode: pl.articleCode,
      description: pl.description || null,
      stockItemId: pl.stockItemId || null,
      qtySold: String(pl.qtySold),
      salePricePerUnit: String(pl.salePricePerUnit),
      baseUnitCostUsd: String(pl.baseUnitCostUsd),
      landedUnitCostUsd: String(pl.landedUnitCostUsd),
      finalUnitCostUsd: String(pl.finalUnitCostUsd),
    }))
  );

  await tx.update(spSales).set({ voucherId: voucher.id }).where(eq(spSales.id, sale.id));
  return { ...sale, voucherId: voucher.id, lines: postedLines };
}
