// Extracted from ./updateSaleService.ts
import { type DbTransaction } from "../../../db";
import { salesItems, voucherEntries } from "@shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { matchUnchangedPosEditLines } from "./unchangedPosEditLines";
import type Decimal from "decimal.js";
import type { PosEditSaleItemInput } from "./posEditSaleTypes";
import { fetchSpEditDeductionPerQty } from "./posEditSaleHelpers";
import { reverseOriginalSaleInventory, clearOldSaleRecords } from "./reverseOriginalSaleInventory";
import {
  postReversalResidualTx,
  saleCogsInventoryCreditTx,
} from "../../inventory/value-exact-reversal/valueExactReversal";
import { rebuildSaleItems } from "./rebuildSaleItems";
import { nextCanonicalSourceRevision } from "../../inventory/canonicalSourceRevision";
import { updateVoucherRecord } from "./updateSaleVoucher";
import { rebuildSaleAccountingEntries } from "./rebuildSaleAccounting";
import {
  isGoldenCoastPosCompany,
  postGoldenCoastPosAccountingTx,
  retireGoldenCoastPosAccountingTx,
} from "../goldenCoastPosAccounting";
import { postSaleCogsTx } from "../../accounting/perpetualInventory/saleCogs";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { isPerpetualInventoryActive } from "../../accounting/perpetualInventory/cutover";
import { spDeductionAmount, spPayableAfterDeduction } from "../spDeduction";
import { toMoney } from "../../../lib/money";
import { rebalanceVoucherRoundingTx } from "../../accounting/engineRounding";
import { editedZmwSaleAmounts } from "./posZmwEditedAmounts";
import { phase9PosFollowUpCaptureActive } from "../../../edge/posOutbox";
import type { preparePosSaleUpdate } from "./preparePosSaleUpdate";
import { defined } from "@shared/defined";

type RebuildPosSaleUpdateInput = Pick<
  Extract<Awaited<ReturnType<typeof preparePosSaleUpdate>>, { done: false }>,
  | "isSpCompanyEdit"
  | "targetLocationId"
  | "voucherId"
  | "lockedVoucher"
  | "currentCompanyId"
  | "items"
  | "canSellNegativeStock"
  | "description"
  | "locationChanged"
  | "oldLocationId"
  | "voucherDate"
  | "isCreditSale"
  | "rawPaymentAccountType"
  | "rawPaymentAccountId"
  | "editSpPayableAccountId"
  | "editSpDeductionClrAccountId"
  | "userId"
  | "username"
>;

export async function rebuildPosSaleUpdate(
  {
    isSpCompanyEdit,
    targetLocationId,
    voucherId,
    lockedVoucher,
    currentCompanyId,
    items,
    canSellNegativeStock,
    description,
    locationChanged,
    oldLocationId,
    voucherDate,
    isCreditSale,
    rawPaymentAccountType,
    rawPaymentAccountId,
    editSpPayableAccountId,
    editSpDeductionClrAccountId,
    userId,
    username,
  }: RebuildPosSaleUpdateInput,
  tx: DbTransaction
) {
  const editSpDeductionPerQty = await fetchSpEditDeductionPerQty(isSpCompanyEdit, targetLocationId, tx);
  const oldEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
  const oldSalesItems = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId)).for("update");
  oldSalesItems.sort((a, b) => a.stockItemId - b.stockItemId);

  const canonicalRevision = await loadCanonicalRevision(tx, lockedVoucher, voucherId);

  const isGoldenCoastEdit = isSpCompanyEdit && (await isGoldenCoastPosCompany(tx, currentCompanyId));
  const clientSaleId = String(lockedVoucher.clientSaleId ?? "").trim();
  if (isGoldenCoastEdit && clientSaleId) {
    // Golden Coast settlement journals represent the CURRENT POS state. Retire
    // every active programme-generated settlement (including marker-less
    // recovery rows) before rebuilding the edited amount in this transaction.
    await retireGoldenCoastPosAccountingTx({
      tx,
      companyId: currentCompanyId,
      clientSaleId,
    });
  }

  const oldItemsMap = new Map(oldSalesItems.map((item) => [item.id, item]));
  const cogsBefore = await saleCogsInventoryCreditTx(tx, lockedVoucher.companyId, voucherId);
  const preservedItems = matchUnchangedPosEditLines(
    oldSalesItems,
    items as PosEditSaleItemInput[],
    locationChanged || isSpCompanyEdit
  );
  const preservedIds = new Set([...preservedItems.values()].map((row) => row.id));
  const changedOldItems = oldSalesItems.filter((row) => !preservedIds.has(row.id));
  const restatementResiduals: Array<{ stockItemId: number; locationId: number; value: Decimal }> = [];
  const restoredDelta = await reverseOriginalSaleInventory(
    tx,
    lockedVoucher,
    changedOldItems,
    canonicalRevision,
    isSpCompanyEdit ? undefined : (row) => restatementResiduals.push(row)
  );
  if (!preservedIds.size) await clearOldSaleRecords(tx, voucherId);
  else if (changedOldItems.length)
    await tx.delete(salesItems).where(
      and(
        eq(salesItems.voucherId, voucherId),
        inArray(
          salesItems.id,
          changedOldItems.map((row) => row.id)
        )
      )
    );

  const rebuildResult = await rebuildSaleItems(tx, {
    voucherId,
    targetLocationId,
    // Shape-checked by validateItemsPositive above; the symbol override can
    // only be present on trusted in-process payloads.
    items: items as PosEditSaleItemInput[],
    oldItemsMap,
    canSellNegativeStock,
    companyId: lockedVoucher.companyId,
    canonicalRevision,
    useExactErpCost: !isSpCompanyEdit,
    preservedItems,
  });

  const keepUsdPosting = isSpCompanyEdit || phase9PosFollowUpCaptureActive(); // LAN/PC edits replay cent-rounded
  const zmwAmounts = editedZmwSaleAmounts(lockedVoucher, items as PosEditSaleItemInput[], keepUsdPosting);
  const saleGrandTotal = zmwAmounts?.usdTotal ?? rebuildResult.grandTotal;

  await updateVoucherRecord(tx, {
    voucherId,
    description: typeof description === "string" ? description : null,
    grandTotal: saleGrandTotal,
    locationChanged,
    targetLocationId,
    oldLocationId,
    voucherDate: typeof voucherDate === "string" ? voucherDate : undefined,
    isCreditSale: Boolean(isCreditSale),
  });

  await rebuildSaleAccountingEntries(tx, {
    voucherId,
    oldEntries,
    grandTotal: saleGrandTotal,
    nativeZmwTotal: zmwAmounts?.nativeTotal,
    paymentAccountType: rawPaymentAccountType,
    paymentAccountId: rawPaymentAccountId,
    isSpCompanyEdit,
    editSpPayableAccountId,
    editSpDeductionClrAccountId,
    totalQtySoldEdit: rebuildResult.totalQtySoldEdit,
    editSpDeductionPerQty,
    currency: lockedVoucher.currency || "USD",
    exchangeRate: lockedVoucher.exchangeRate ? String(lockedVoucher.exchangeRate) : null,
  });

  // Phase 22 A (D3): the rounding remainder of an engine voucher's new lines.
  await rebalanceVoucherRoundingTx(tx, { companyId: lockedVoucher.companyId, voucherId });

  const isGoldenCoastCashSale = () => isGoldenCoastEdit && clientSaleId && !isCreditSale;
  if (isGoldenCoastCashSale()) {
    const oldPaymentEntry = oldEntries.find((entry) => toMoney(entry.debitAmount).gt(0));
    const { normalizedPaymentId, normalizedPaymentType } = resolveGoldenCoastPayment(
      rawPaymentAccountType,
      rawPaymentAccountId,
      oldPaymentEntry
    );
    const payableAmount = Math.max(
      0,
      spPayableAfterDeduction(
        rebuildResult.grandTotal,
        spDeductionAmount(rebuildResult.totalQtySoldEdit, editSpDeductionPerQty)
      )
    );
    await postGoldenCoastPosAccountingTx({
      tx,
      companyId: currentCompanyId,
      locationId: targetLocationId,
      clientSaleId,
      revision: `edit${canonicalRevision}`,
      saleDate: String(voucherDate || lockedVoucher.voucherDate),
      amountUsd: rebuildResult.grandTotal,
      paymentAccountType: normalizedPaymentType,
      paymentAccountId: normalizedPaymentId,
      supplierPayableAccountId: defined(editSpPayableAccountId, "SP POS payable account"),
      payableAmountUsd: payableAmount,
      actor: { userId, username, reason: `Edit Golden Coast itemized POS sale ${lockedVoucher.voucherNumber}` },
    });
  }

  await recordPeriodicRestatementTx(
    tx,
    lockedVoucher.companyId,
    voucherId,
    canonicalRevision,
    isSpCompanyEdit,
    restatementResiduals
  );
  // Perpetual inventory (wave 8.1): the edited sale's COGS replaces the old one.
  if (!isSpCompanyEdit) {
    await postSaleCogsTx(tx, {
      companyId: lockedVoucher.companyId,
      saleVoucherId: voucherId,
      saleVoucherNumber: lockedVoucher.voucherNumber,
      voucherDate: String(voucherDate || lockedVoucher.voucherDate),
      locationId: targetLocationId,
      relieved: rebuildResult.relieved,
      optional: lockedVoucher.optional === true,
    });
    // What the restore of the old lines moved beyond the COGS journal it
    // replaced (stock sold since, a legacy line) keeps the ledger with the
    // sub-ledger.
    await postReversalResidualTx(tx, {
      companyId: lockedVoucher.companyId,
      sourceType: "pos-edit",
      sourceId: `${voucherId}:${Date.now().toString(36)}`,
      reference: lockedVoucher.voucherNumber,
      subLedgerDelta: restoredDelta.minus(rebuildResult.newlyRelieved),
      ledgerDelta: cogsBefore.minus(await saleCogsInventoryCreditTx(tx, lockedVoucher.companyId, voucherId)),
      actor: { userId, username },
      locationId: targetLocationId,
    });
  }
  return { oldSalesItems, isGoldenCoastEdit, rebuildResult, saleGrandTotal };
}

async function loadCanonicalRevision(
  tx: DbTransaction,
  lockedVoucher: RebuildPosSaleUpdateInput["lockedVoucher"],
  voucherId: number
) {
  return await nextCanonicalSourceRevision(tx, lockedVoucher.companyId, "pos-sale", String(voucherId));
}

function resolveGoldenCoastPayment(
  rawPaymentAccountType: RebuildPosSaleUpdateInput["rawPaymentAccountType"],
  rawPaymentAccountId: RebuildPosSaleUpdateInput["rawPaymentAccountId"],
  oldPaymentEntry: { bankAccountId: number | null; ledgerAccountId: number | null } | undefined
) {
  const resolvePaymentType = (): "bank" | "cash" =>
    rawPaymentAccountType === "bank" || rawPaymentAccountType === "cash"
      ? rawPaymentAccountType
      : oldPaymentEntry?.bankAccountId
        ? "bank"
        : "cash";
  const normalizedPaymentType = resolvePaymentType();
  const resolvePaymentAccount = () =>
    Number(rawPaymentAccountId || oldPaymentEntry?.bankAccountId || oldPaymentEntry?.ledgerAccountId || 0);
  const normalizedPaymentId = resolvePaymentAccount();
  if (!Number.isInteger(normalizedPaymentId) || normalizedPaymentId <= 0) {
    throw new Error("Golden Coast POS edit requires a valid cash or bank payment account");
  }

  return { normalizedPaymentId, normalizedPaymentType };
}
async function recordPeriodicRestatementTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  canonicalRevision: Awaited<ReturnType<typeof loadCanonicalRevision>>,
  isSpCompanyEdit: boolean,
  restatementResiduals: Array<{ stockItemId: number; locationId: number; value: Decimal }>
) {
  // For periodic inventory the report replays the replacement document on its
  // booked date. Persist only item-level excess restoration as separate
  // historical evidence, atomically with the edit. No balancing voucher.
  const editDay = await companyBusinessDate(companyId, tx);
  if (!isSpCompanyEdit && !(await isPerpetualInventoryActive(tx, companyId, editDay))) {
    for (const [index, row] of restatementResiduals.entries()) {
      const sourceId = `${voucherId}:${canonicalRevision}:${index}`;
      await tx.execute(sql`
        INSERT INTO inventory_value_movements
          (company_id, source_number, source_type, source_id, movement_date,
           stock_item_id, location_id, quantity_delta, value_delta)
        VALUES (${companyId}, ${`POS-EDIT-RESTATEMENT-${companyId}-${sourceId}`},
          'pos-edit-restatement', ${sourceId}, ${editDay}::date,
          ${row.stockItemId}, ${row.locationId}, 0, ${row.value.toFixed(2)})
      `);
    }
  }
}
