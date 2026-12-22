/**
 * server/services/pos/edit/updateSaleService.ts
 *
 * PHASE 20 — POS Backend Edit-Sale Structural Split.
 *
 * Edits lock the voucher and its inventory/accounting state transactionally.
 */
import { offlineEdgeText } from "../../../i18n/offlineEdgeMessages";
import { db, type DbTransaction } from "../../../db";
import { logger } from "../../../lib/logger";
import { storage } from "../../../storage";
import { recalculateIntercompanyForDate } from "../../../routes/helpers/_helpers";
import { writePosSaleUpdateAuditTx } from "./posSaleUpdateAudit";
import { salesItems, voucherEntries, stockItems, vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import type {
  HandlerErrorResult,
  PosSaleUpdateResponseBody,
  SpEditAccountingContext,
  UpdatePosSaleParams,
} from "./posEditSaleTypes";
import { fetchSpEditAccountingContext } from "./posEditSaleHelpers";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  validateItemsPositive,
  loadAndValidateExistingVoucher,
  applyPosRoleRestrictions,
} from "./validateEditSaleRequest";
import { toMoney } from "../../../lib/money";
import { phase9PosFollowUpCaptureActive } from "../../../edge/posOutbox";
import { capturePosSaleEditOfflineTx } from "./posSaleEditOfflineCapture";
import { preparePosSaleUpdate, type PosSaleUpdateTransactionResult } from "./preparePosSaleUpdate";
export type { PosSaleUpdateTransactionResult } from "./preparePosSaleUpdate";
import { rebuildPosSaleUpdate } from "./rebuildPosSaleUpdate";
import { postClosedPosPriceCorrectionTx } from "./postClosedPosPriceCorrection";
import { VoucherCorrectionError } from "../../accounting/voucherCorrection";
import { defined } from "@shared/defined";

function err(result: HandlerErrorResult): { status: number; body: PosSaleUpdateResponseBody } {
  // HandlerErrorResult bodies are plain JSON message objects; the response
  // body type keeps arbitrary fields indexable for res.json().
  return { status: result.status, body: result.body as PosSaleUpdateResponseBody };
}

/**
 * Apply one POS sale edit using a caller-owned transaction.
 *
 * The public updatePosSale() wrapper still opens its own transaction for normal
 * single-sale edits. Bulk correction tools can call this core repeatedly inside
 * one outer transaction so either every voucher edit commits or none do.
 */
export async function applyPosSaleUpdateTx(
  tx: DbTransaction,
  params: UpdatePosSaleParams,
  spContext: SpEditAccountingContext
): Promise<PosSaleUpdateTransactionResult> {
  const posSaleUpdate = await preparePosSaleUpdate(params, spContext, tx);
  if (posSaleUpdate.done) return posSaleUpdate.value;
  const {
    voucherId,
    currentCompanyId,
    userId,
    username,
    canSellNegativeStock,
    isSpCompanyEdit,
    editSpPayableAccountId,
    editSpDeductionClrAccountId,
    description,
    items,
    rawPaymentAccountType,
    rawPaymentAccountId,
    isCreditSale,
    voucherDate,
    lockedVoucher,
    editContext,
    targetLocationId,
    oldLocationId,
    locationChanged,
  } = posSaleUpdate;

  const rebuildPosSaleUpdateResult = await rebuildPosSaleUpdate(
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
    },
    tx
  );
  const { oldSalesItems, isGoldenCoastEdit, rebuildResult, saleGrandTotal } = rebuildPosSaleUpdateResult;

  return {
    existingVoucher: lockedVoucher,
    targetLocationId,
    grandTotal: saleGrandTotal,
    totalQtySoldEdit: rebuildResult.totalQtySoldEdit,
    isGoldenCoastEdit,
    editBefore: editContext.before,
    auditOldItems: oldSalesItems.map((item) => ({
      stockItemId: item.stockItemId,
      quantity: item.quantity,
      rate: item.sellingPrice,
      totalAmount: item.totalSales,
    })),
  };
}

/** Closed-period sales are corrected by appended vouchers, online only. */
async function postClosedPeriodCorrection(
  params: UpdatePosSaleParams,
  lanCapture: boolean
): Promise<{ status: number; body: PosSaleUpdateResponseBody }> {
  if (lanCapture)
    return err({
      status: 409,
      body: {
        code: "CLOSED_POS_CORRECTION_ONLINE_ONLY",
        message: "Closed-period corrections require the online ERP.",
      },
    });
  try {
    return await db.transaction((tx) => postClosedPosPriceCorrectionTx(tx, params));
  } catch (error) {
    if (error instanceof VoucherCorrectionError) return err({ status: error.statusCode, body: error.body() });
    throw error;
  }
}

async function readUpdatedCustomerAccount(voucherId: number, isCreditSale: unknown) {
  let customerAccount = null;
  if (isCreditSale) {
    const updatedEntries = await db.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
    const debitEntry = updatedEntries.find((entry) => toMoney(entry.debitAmount).gt(0));
    if (debitEntry?.ledgerAccountId) {
      customerAccount = await storage.getLedgerAccountById(debitEntry.ledgerAccountId);
    }
  }
  return customerAccount;
}

/** The saved sale as the response shows it, read after the edit commits. */
async function readUpdatedPosSale(voucherId: number, targetLocationId: number, isCreditSale: unknown) {
  const [updatedVoucher] = await db.select().from(vouchers).where(eq(vouchers.id, voucherId)).limit(1);
  const updatedSalesItems = await db
    .select({
      id: salesItems.id,
      stockItemId: salesItems.stockItemId,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
      quantity: salesItems.quantity,
      sellingPrice: salesItems.sellingPrice,
      costPrice: salesItems.costPrice,
      totalSales: salesItems.totalSales,
      totalCost: salesItems.totalCost,
      profit: salesItems.profit,
      rate: salesItems.sellingPrice,
      rateUSD: salesItems.sellingPrice,
    })
    .from(salesItems)
    .innerJoin(stockItems, eq(salesItems.stockItemId, stockItems.id))
    .where(eq(salesItems.voucherId, voucherId));

  const updatedLocation = await storage.getLocationById(targetLocationId);
  const customerAccount = await readUpdatedCustomerAccount(voucherId, isCreditSale);
  return { updatedVoucher, updatedSalesItems, updatedLocation, customerAccount };
}

export async function updatePosSale(
  params: UpdatePosSaleParams
): Promise<{ status: number; body: PosSaleUpdateResponseBody }> {
  const { voucherId, currentCompanyId, userId, username, userRole, body } = params;

  const spContextResult = await fetchSpEditAccountingContext(currentCompanyId);
  if ("error" in spContextResult) return err(spContextResult.error);
  const { items, isCreditSale, voucherDate, locationId: newLocationId } = body;
  const hasLeastOneRequired = () => !items || !Array.isArray(items) || items.length === 0;
  if (hasLeastOneRequired()) {
    return { status: 400, body: { message: "At least one item is required" } };
  }
  validateItemsPositive(items);

  // Fast validation before opening the transaction. The same state-sensitive
  // checks are repeated against the locked voucher in applyPosSaleUpdateTx().
  const voucherResult = await loadAndValidateExistingVoucher(voucherId, currentCompanyId);
  if ("error" in voucherResult) return err(voucherResult.error);
  const preExistingVoucher = voucherResult.existingVoucher;

  const blockedVoucherReason = voucherMutationBlockReason(preExistingVoucher);
  if (blockedVoucherReason) {
    return err({ status: 403, body: { message: blockedVoucherReason } });
  }

  const preRestrictionResult = applyPosRoleRestrictions(userRole, newLocationId, preExistingVoucher.locationId);
  if ("error" in preRestrictionResult) return err(preRestrictionResult.error);

  // LAN server or PC entry mode: the edit is recorded; supplier-partner edits stay online-only.
  const lanCapture = phase9PosFollowUpCaptureActive();
  if (lanCapture && spContextResult.context.isSpCompanyEdit) {
    return err({
      status: 409,
      body: { code: "EDGE_POS_OFFLINE_COMPANY_UNSUPPORTED", message: offlineEdgeText("posCompanyOnlineOnly") },
    });
  }

  if (body.closedPeriodCorrectionRevision !== undefined) return postClosedPeriodCorrection(params, lanCapture);

  // Phase 21 (B): the edit audit is written on the edit's transaction.
  const transactionResult = await db.transaction(async (tx) => {
    const result = await applyPosSaleUpdateTx(tx, params, spContextResult.context);
    if (!result.error) {
      await writePosSaleUpdateAuditTx(tx, { voucherId, companyId: currentCompanyId, userId, username }, result);
      if (lanCapture) await capturePosSaleEditOfflineTx(tx, params);
    }
    return result;
  });
  if (transactionResult.error) return err(transactionResult.error);

  const existingVoucher = defined(transactionResult.existingVoucher, "existing POS voucher");
  const targetLocationId = defined(transactionResult.targetLocationId, "target POS location");

  const { updatedVoucher, updatedSalesItems, updatedLocation, customerAccount } = await readUpdatedPosSale(
    voucherId,
    targetLocationId,
    isCreditSale
  );

  const oldDate = existingVoucher.voucherDate;
  // The request's voucherDate is untyped JSON; the string form is what the
  // recalculation set and the comparison below have always received.
  const newDate = voucherDate ? String(voucherDate) : oldDate;
  const datesToRecalc = new Set<string>([oldDate]);
  if (newDate !== oldDate) datesToRecalc.add(newDate);
  if (!transactionResult.isGoldenCoastEdit) {
    for (const date of datesToRecalc) {
      recalculateIntercompanyForDate(currentCompanyId, date).catch((error) =>
        logger.error("[IntercompanyPOS Recalc] Unhandled:", { error })
      );
    }
  }

  return {
    status: 200,
    body: {
      voucher: updatedVoucher,
      location: updatedLocation,
      items: updatedSalesItems,
      grandTotal: updatedVoucher.totalAmount,
      voucherNumber: updatedVoucher.voucherNumber,
      saleDate: updatedVoucher.voucherDate,
      isCreditSale: !!isCreditSale,
      customer: customerAccount
        ? { id: customerAccount.id, code: customerAccount.code, name: customerAccount.name }
        : null,
    },
  };
}
