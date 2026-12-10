// Extracted from ./spLifecycleRoutes.ts (the Supplier Partner sale reversal transaction).
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import type { Request } from "express";
import { and, eq, sql } from "drizzle-orm";
import { spSaleLines, spSales, spStockMovements, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { adjustSpInventoryAtomic } from "../../../services/sp/spInventoryIntegrity";
import {
  appendSpLifecycleNote,
  assertSpSaleReversible,
  restoredSpLotQuantity,
  SpLifecycleError,
} from "../../../services/sp/spLifecyclePolicy";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../../services/sp/spReleasePolicy";
import { mirroredUsdLines, postFactoryPartyLineVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { firstRow } from "../../../lib/queryResult";

type SpSaleLine = typeof spSaleLines.$inferSelect;

/** The reversal request: which sale, why, on which date, and who asked. */
export type SpSaleReversal = {
  req: Request;
  companyId: number;
  saleId: number;
  reason: string;
  reversalDate: string;
};

/** Locks the sale; refuses a missing, non-reversible or finalized-period sale. */
async function lockReversibleSale(tx: DbTransaction, companyId: number, saleId: number) {
  const sale = firstRow(
    await tx.execute(sql`
              SELECT *
              FROM sp_sales
              WHERE id = ${saleId}
                AND company_id = ${companyId}
              FOR UPDATE
            `)
  );
  if (!sale) {
    throw new SpLifecycleError("Supplier Partner sale not found.", "SP_LIFECYCLE_CONFLICT", 404);
  }
  assertSpSaleReversible(sale.status);

  const finalizedSplit = firstRow(
    await tx.execute(sql`
              SELECT id
              FROM sp_profit_splits
              WHERE company_id = ${companyId}
                AND period_month = TO_CHAR(CAST(${sale.sale_date} AS date), 'YYYY-MM')
                AND finalized_at IS NOT NULL
              LIMIT 1
              FOR UPDATE
            `)
  );
  if (finalizedSplit) {
    throw new SpLifecycleError(
      "This sale belongs to a finalized profit-split period. Reopen that period before reversing the sale.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }
  return sale;
}

/** The sale's lot lines and its locked original voucher entries; each must exist. */
async function loadSaleReversalSources(
  tx: DbTransaction,
  companyId: number,
  saleId: number,
  sale: Record<string, unknown>
) {
  const lines = await tx
    .select()
    .from(spSaleLines)
    .where(and(eq(spSaleLines.saleId, saleId), eq(spSaleLines.companyId, companyId)));
  if (lines.length === 0) {
    throw new SpLifecycleError(
      "The sale has no Supplier Partner lot lines and cannot be reversed safely.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  if (!sale.voucher_id) {
    throw new SpLifecycleError(
      "The sale is missing its accounting voucher and cannot be reversed safely.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  const originalVoucher = firstRow(
    await tx.execute(sql`
              SELECT *
              FROM vouchers
              WHERE id = ${sale.voucher_id}
                AND company_id = ${companyId}
                AND deleted_at IS NULL
              FOR UPDATE
            `)
  );
  if (!originalVoucher) {
    throw new SpLifecycleError(
      "The original sale voucher is unavailable and the sale cannot be reversed safely.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  const originalEntries = await tx
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, Number(sale.voucher_id)));
  if (originalEntries.length === 0) {
    throw new SpLifecycleError(
      "The original sale voucher has no entries and cannot be reversed safely.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }
  return { lines, originalEntries };
}

/** Puts each sold lot quantity back on its locked stock movement and into inventory. */
async function restoreSaleLots(
  tx: DbTransaction,
  companyId: number,
  saleId: number,
  lines: SpSaleLine[],
  reversalVoucher: { id: number }
) {
  for (const line of lines) {
    const movement = firstRow(
      await tx.execute(sql`
                SELECT *
                FROM sp_stock_movements
                WHERE id = ${line.movementId}
                  AND company_id = ${companyId}
                FOR UPDATE
              `)
    );
    if (!movement) {
      throw new SpLifecycleError(
        `Stock lot #${line.movementId} is missing; no part of the sale was reversed.`,
        "SP_LIFECYCLE_CONFLICT",
        409
      );
    }

    const restoredRemaining = restoredSpLotQuantity({
      qtyIn: movement.qty_in,
      qtyRemaining: movement.qty_remaining,
      qtyToRestore: line.qtySold,
      context: `Supplier Partner sale #${saleId} lot #${line.movementId}`,
    });

    await tx
      .update(spStockMovements)
      .set({ qtyRemaining: String(restoredRemaining) })
      .where(and(eq(spStockMovements.id, line.movementId), eq(spStockMovements.companyId, companyId)));

    await adjustSpInventoryAtomic(tx, {
      companyId,
      locationId: movement.location_id,
      stockItemId: movement.stock_item_id,
      deltaQty: Number(line.qtySold),
      incomingRate: Number(line.finalUnitCostUsd),
      context: `SP sale reversal #${saleId} lot #${line.movementId}`,
      sourceVoucherType: "SP_SALE_REVERSAL",
      sourceVoucherId: reversalVoucher.id,
    });
  }
}

export async function reverseSpSaleTx(tx: DbTransaction, reversal: SpSaleReversal) {
  const { req, companyId, saleId, reason, reversalDate } = reversal;
  const sale = await lockReversibleSale(tx, companyId, saleId);
  const { lines, originalEntries } = await loadSaleReversalSources(tx, companyId, saleId, sale);

  // Phase 22 (C): the exact mirror of the sale voucher, posted with the
  // sale's reversal identity before the stock is restored (the stock
  // events reference it); family number with the generation (was Date.now()).
  const { voucherId: reversalVoucherId } = await postFactoryPartyLineVoucherTx(tx, {
    companyId,
    voucherNumber: (generation) => `SP-SALE-REV-${saleId}-${generation}`,
    voucherDate: reversalDate,
    description: releaseDebtEnglish(`Supplier Partner sale reversal #${saleId} — ${reason}`),
    currency: SP_RELEASE_CURRENCY,
    fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
    sourceModule: "SP",
    source: { sourceType: "sp-sale-reversal", sourceId: `${companyId}:${saleId}`, phase: "mirror" },
    lines: mirroredUsdLines(originalEntries, `SP sale #${saleId} reversal`),
  });
  const reversalVoucher = { id: reversalVoucherId };

  await restoreSaleLots(tx, companyId, saleId, lines, reversalVoucher);

  const notes = appendSpLifecycleNote({
    existingNotes: sale.notes,
    action: "SALE REVERSED",
    reason,
    username: req.user?.username ?? req.session?.username,
    date: reversalDate,
  });

  const [updatedSale] = await tx
    .update(spSales)
    .set({ status: "reversed", notes })
    .where(and(eq(spSales.id, saleId), eq(spSales.companyId, companyId)))
    .returning();

  return {
    sale: updatedSale,
    reversalVoucherId: reversalVoucher.id,
    restoredLineCount: lines.length,
  };
}
