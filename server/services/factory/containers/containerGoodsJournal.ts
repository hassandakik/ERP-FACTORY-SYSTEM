import { HttpError } from "../../../lib/httpError";
import { restateImportCreditTx, restateVoucherEntryAmountsTx } from "../../accounting/replaceVoucherEntriesTx";
import type { FactoryVoucherEditActor } from "../factoryVoucherCorrection";
import { resolveStoredFxRateOrThrow } from "../../../services/factory/currencyConversion";
import { factoryContainers, voucherEntries, vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { normFactoryEntry } from "../factoryVoucherEntryAmounts";
import { postFactoryVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../../services/factory/factoryVoucherCorrection";
import { toMoney } from "../../../lib/money";

type PostingContext = { actor: FactoryVoucherEditActor; voucherDate: () => string };
import type { planFactoryContainerUpdateSync } from "../../../routes/factory/containers/updateSyncPlan";
import type { DbTransaction } from "../../../db";

type PlanFactoryContainerUpdateSyncResult = Awaited<ReturnType<typeof planFactoryContainerUpdateSync>>;

type Entries = (typeof voucherEntries.$inferSelect)[];
function assertConverted(goodsCcy: string, importEntries: Entries) {
  // A non-USD legacy voucher lacks the historical native/base record.
  // Do not rewrite such history with today's or the container's
  // currently displayed rate; it requires the reviewed FX repair.
  if (
    goodsCcy !== "USD" &&
    importEntries.some(
      (line) => !line.transactionCurrency || line.baseDebitAmount == null || line.baseCreditAmount == null
    )
  ) {
    throw new Error(
      "This import journal has unconverted historical FX entries. Review and repair its original rate before changing the goods posting."
    );
  }
}
function journalSides(importEntries: Entries) {
  const debitLines = importEntries.filter((line) => toMoney(line.debitAmount).greaterThan(0));
  const creditLines = importEntries.filter((line) => toMoney(line.creditAmount).greaterThan(0));
  if (
    importEntries.length !== 2 ||
    debitLines.length !== 1 ||
    creditLines.length !== 1 ||
    !debitLines[0].ledgerAccountId ||
    !creditLines[0].factorySupplierId
  ) {
    throw new Error("Import journal has an unexpected entry shape. Review its postings before editing.");
  }
  return { debitLines, creditLines };
}
export async function syncGoods(
  tx: DbTransaction,
  context: PostingContext,
  updated: typeof factoryContainers.$inferSelect,
  plan: Extract<PlanFactoryContainerUpdateSyncResult, { existingImports: unknown }>
) {
  const { companyId } = updated;
  const { existingImports, firstGoodsCostAccountId, previousGoodsValue } = plan;
  const goodsValue = toMoney(updated.totalKg).times(toMoney(updated.ratePerKg));
  if (goodsValue.lessThanOrEqualTo(0) || !updated.supplierId) {
    requireNoImport(existingImports.length);
  } else {
    const goodsCcy = updated.currencyCode || "USD";
    const goodsFx = resolveStoredFxRateOrThrow(goodsCcy, updated.fxRateToUsd, updated.fxRateConfirmed);
    const importVoucher = existingImports[0];
    if (importVoucher) {
      const importEntries = await tx
        .select()
        .from(voucherEntries)
        .where(eq(voucherEntries.voucherId, importVoucher.id));

      const { debitLines, creditLines } = journalSides(importEntries);
      assertConverted(goodsCcy, importEntries);
      const supplierId = updated.supplierId;
      const normalizedDr = normFactoryEntry(goodsCcy, goodsValue.toFixed(), "0", goodsFx);
      const normalizedCr = normFactoryEntry(goodsCcy, "0", goodsValue.toFixed(), goodsFx);
      await editPostedFactoryVoucherTx(
        tx,
        {
          companyId: companyId,
          voucherIds: [importVoucher.id],
          reason: "factory-container-goods-resync",
          actor: context.actor,
        },
        async () => {
          await tx
            .update(vouchers)
            .set({
              totalAmount: goodsValue.toFixed(2),
              currency: goodsCcy,
              exchangeRate: String(goodsFx),
            })
            .where(eq(vouchers.id, importVoucher.id));
          const changed = await restateVoucherEntryAmountsTx(tx, {
            voucherId: importVoucher.id,
            entryId: debitLines[0].id,
            amounts: normalizedDr,
          });
          if (!changed) throw HttpError.coded(409, "VOUCHER_LINE_CHANGED");
          await restateImportCreditTx(tx, creditLines[0], normalizedCr, supplierId);
        }
      );
    } else if (firstGoodsCostAccountId && previousGoodsValue.isZero()) {
      await firstImport(tx, context, updated, {
        firstGoodsCostAccountId,
        goodsValue,
        goodsCcy,
        goodsFx,
        supplierId: updated.supplierId,
      });
    } else {
      // Legacy positive-value (or previously reversed) imports still
      // require explicit review; an edit must never re-create history.
      throw new Error(
        "This container has no goods-import journal. Review it in the import-credit backfill preview and post the missing journal explicitly before editing its goods or supplier."
      );
    }
  }
}
function requireNoImport(count: number) {
  if (count > 0) {
    throw new Error(
      "A posted goods-import journal cannot lose its purchase supplier or goods amount. Use an audited reversal."
    );
  }
}
async function firstImport(
  tx: DbTransaction,
  context: PostingContext,
  updated: typeof factoryContainers.$inferSelect,
  {
    firstGoodsCostAccountId,
    goodsValue,
    goodsCcy,
    goodsFx,
    supplierId,
  }: {
    firstGoodsCostAccountId: number;
    goodsValue: ReturnType<typeof toMoney>;
    goodsCcy: string;
    goodsFx: ReturnType<typeof resolveStoredFxRateOrThrow>;
    supplierId: number;
  }
) {
  const { id, companyId } = updated;
  // An explicit first-time goods entry on a previously zero-value
  // container: Dr import cost / Cr the selected goods supplier.
  // Post on the edit date rather than silently backdating a liability.
  await postFactoryVoucherTx(tx, {
    companyId: companyId,
    voucherNumber: (generation) => `FACTORY-IMPORT-${id}-${generation}`,
    voucherDate: context.voucherDate(),
    description: `Goods import - container ${updated.containerNumber}`,
    currency: goodsCcy,
    fxRateToUsd: String(goodsFx),
    source: { sourceType: "factory-container-import", sourceId: id, phase: "goods" },
    lines: [
      {
        ledgerAccountId: firstGoodsCostAccountId,
        debit: goodsValue,
        narration: `Goods import cost - container ${updated.containerNumber}`,
      },
      {
        factorySupplierId: supplierId,
        credit: goodsValue,
        narration: `Goods payable to supplier - container ${updated.containerNumber}`,
      },
    ],
  });
}
