/** Legacy cost-only journals and corrected totals for an original Retail supplier purchase cost correction. */
import { and, eq, inArray } from "drizzle-orm";
import {
  accountingPostingRequests,
  ledgerAccounts,
  retailVariantInventory,
  voucherEntries,
  type Voucher,
  type VoucherEntry,
} from "@shared/schema";
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { normalizeVoucherEntryAmounts } from "../../accounting/currencyAmounts";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import { ensureRetailAccountingSettingsTx } from "../retail-accounting-settings/retailAccountingSettingsService";
import { check, money, cents } from "./retailPurchaseCorrectionGuards";
import type { ReceiptCosts } from "./retailSupplierPurchaseOriginalEvidence";

type Stock = typeof retailVariantInventory.$inferSelect;
type Marker = typeof accountingPostingRequests.$inferSelect;

function isLiveRetailStockJournal(journal: Voucher, markers: Marker[]): boolean {
  return (
    journal.postedByEngine &&
    !journal.optional &&
    !journal.reversalOfVoucherId &&
    journal.sourceModule === "Retail" &&
    journal.currency === "USD" &&
    markers.some((marker) => marker.voucherId === journal.id)
  );
}

/** Locks one legacy adjustment journal and returns its exact inventory delta. */
async function verifyLegacyJournalTx(
  tx: DbTransaction,
  companyId: number,
  journal: Voucher,
  ctx: { markers: Marker[]; inventory: VoucherEntry; adjustmentId: number }
): Promise<Decimal> {
  const { inventory } = ctx;
  await assertVoucherEditableTx(tx, journal.id, { companyId, purpose: "delete" });
  check(isLiveRetailStockJournal(journal, ctx.markers), "legacy adjustment is not a live Retail stock journal");
  const lines = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, journal.id)))
    .for("update");
  const inv = lines.find((line) => line.ledgerAccountId === inventory.ledgerAccountId && line.supplierId == null);
  const adj = lines.find((line) => line.ledgerAccountId === ctx.adjustmentId && line.supplierId == null);
  check(
    lines.length === 2 &&
      inv &&
      adj &&
      lines.every((line) => line.bankAccountId == null && line.customerId == null) &&
      inv.transactionCurrency === "USD" &&
      adj.transactionCurrency === "USD",
    "legacy adjustment contains other accounting effects"
  );
  const delta = money(inv.debitAmount).minus(inv.creditAmount ?? 0);
  check(
    delta.plus(money(adj.debitAmount).minus(adj.creditAmount ?? 0)).isZero() && delta.abs().eq(journal.totalAmount),
    "legacy adjustment is not balanced"
  );
  return delta;
}

/** Proves every legacy cost-only journal is a live, provenance-marked inventory adjustment and sums their delta. */
export async function verifyLegacyJournalsTx(
  tx: DbTransaction,
  companyId: number,
  legacy: Voucher[],
  expectedLegacyVoucherIds: readonly number[] | undefined,
  inventory: VoucherEntry
) {
  let legacyDelta = money(0);
  const legacyIds = legacy.map((row) => row.id);
  if (expectedLegacyVoucherIds) {
    check(
      [...expectedLegacyVoucherIds].sort((a, b) => a - b).join(",") === legacyIds.join(","),
      "legacy voucher identities changed"
    );
  }
  if (legacyIds.length) {
    const markers = await tx
      .select()
      .from(accountingPostingRequests)
      .where(
        and(
          eq(accountingPostingRequests.companyId, companyId),
          inArray(accountingPostingRequests.voucherId, legacyIds),
          eq(accountingPostingRequests.sourceType, "retail-stock-product")
        )
      );
    const [adjustment] = await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "RETAIL-INVENTORY-ADJUSTMENT")));
    check(adjustment && markers.length === legacyIds.length, "legacy journal provenance is missing");
    for (const journal of legacy) {
      const delta = await verifyLegacyJournalTx(tx, companyId, journal, {
        markers,
        inventory,
        adjustmentId: adjustment.id,
      });
      legacyDelta = legacyDelta.plus(delta);
    }
  }
  return { legacyIds, legacyDelta };
}

/** The corrected receipt totals and voucher amounts, proven to reconcile with the stock valuation. */
export function correctedTotals(
  costs: ReceiptCosts,
  stock: { stocks: Stock[]; quantity: Decimal },
  legacyDelta: Decimal,
  newUnitCost: number
) {
  const { rate, oldUnit, oldNativeTotal, oldBaseTotal, currency } = costs;
  const { stocks, quantity } = stock;
  const currentValue = stocks.reduce(
    (sum, row) => sum.plus(money(row.quantity).times(money(row.averageCost))),
    money(0)
  );
  check(
    cents(currentValue).eq(cents(oldUnit.div(rate).times(quantity)).plus(legacyDelta)),
    "legacy adjustments do not explain current inventory value"
  );

  const newCost = money(newUnitCost);
  const newNativeUnit = newCost.times(rate);
  check(
    newCost.isFinite() && newCost.gte(0) && newNativeUnit.eq(newNativeUnit.toDecimalPlaces(4)),
    "new purchase cost exceeds the original receipt's supported precision"
  );
  const newNativeTotal = oldNativeTotal.plus(newNativeUnit.minus(oldUnit).times(quantity));
  check(
    newNativeTotal.isFinite() && newNativeTotal.gte(0) && newNativeTotal.lt("100000000000000"),
    "corrected supplier receipt amount is outside the supported ledger precision"
  );
  const normalized = { transactionCurrency: currency, baseCurrency: "USD", historicalRate: rate.toFixed(6) };
  const debit = newNativeTotal.isZero()
    ? null
    : normalizeVoucherEntryAmounts({
        ...normalized,
        transactionDebitAmount: newNativeTotal.toFixed(6),
        transactionCreditAmount: "0",
      });
  const credit = newNativeTotal.isZero()
    ? null
    : normalizeVoucherEntryAmounts({
        ...normalized,
        transactionDebitAmount: "0",
        transactionCreditAmount: newNativeTotal.toFixed(6),
      });
  const newBaseTotal = debit?.baseDebitAmount ?? "0.000000";
  const baseDelta = cents(money(newBaseTotal)).minus(cents(oldBaseTotal));
  check(
    baseDelta.minus(legacyDelta).eq(cents(newCost.times(quantity)).minus(cents(currentValue))),
    "revised voucher would not reconcile to the stock valuation"
  );
  return { newCost, newNativeUnit, newNativeTotal, debit, credit, newBaseTotal };
}

/** Proves the original voucher still carries its supplier posting identity. */
export async function assertPostingSourceTx(
  tx: DbTransaction,
  companyId: number,
  originalId: number,
  operationId: number
): Promise<void> {
  const [source] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.voucherId, originalId),
        eq(accountingPostingRequests.sourceType, "retail-supplier-purchase"),
        eq(accountingPostingRequests.sourceId, String(operationId))
      )
    );
  check(source, "original supplier posting identity is missing");
}

/** Stock held at a location with its own inventory ledger would need a reallocation, so refuse it. */
export async function assertInventoryAccountsTx(
  tx: DbTransaction,
  companyId: number,
  stocks: Stock[],
  inventory: VoucherEntry
): Promise<void> {
  // A transfer to a location with its own inventory ledger needs a more detailed
  // accounting reallocation. Do not silently move value onto the wrong account.
  for (const stock of stocks.filter((row) => money(row.quantity).gt(0))) {
    const settings = await ensureRetailAccountingSettingsTx(tx, companyId, stock.locationId);
    check(
      settings.inventoryAssetLedgerAccountId === inventory.ledgerAccountId,
      "stock is held under a different inventory account"
    );
  }
}
