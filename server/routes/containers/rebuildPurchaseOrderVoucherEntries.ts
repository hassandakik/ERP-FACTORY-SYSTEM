// Extracted from ./containerFreightWriteRoutesVoucherResync.ts
import { voucherEntries } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { isCreditOnlyEntry as isCreditOnly, isDebitOnlyEntry as isDebitOnly } from "./containerHelpers";
import { moneyString } from "../../lib/money";
import { usdLineAmounts } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import type { Request } from "express";
import type { DbTransaction } from "../../db";
import type { updatePurchaseOrderVoucherTotal } from "./updatePurchaseOrderVoucherTotal";
import {
  type ContainerFreightWriteRoutesStepResult,
  type LockedPurchaseOrderUpdateResult,
} from "./updatePurchaseOrderVoucherTotal";

export async function rebuildPurchaseOrderVoucherEntries(
  { existingEntries }: Pick<Awaited<ReturnType<typeof updatePurchaseOrderVoucherTotal>>, "existingEntries">,
  {
    newFreightParentAccountId,
    tx,
    newGrandTotal,
    supplierTotal,
    newFreight,
    _freightNarration,
    poVoucherId,
  }: VoucherRebuildInput
) {
  // ── Same-company parent freight ──────────────────────────────────────
  // The PO is on the parent company itself (or there is no interco config).
  // The user pays freight themselves (not via the supplier), so freight is
  // credited to the freight account (a payable) and the supplier is only
  // credited for the goods amount.
  // Structure:
  //   DR Purchases (newGrandTotal — full cost incl. freight)
  //   CR (supplier/payable entry) (supplierTotal — goods only)
  //   CR freightParentAccountId (newFreight — freight payable)
  //
  // Strategy: keep first DR (purchases), keep first non-freight CR (supplier),
  // keep/create freight CR at freightParentAccountId, delete extras.
  let purchasesEntryId: number | null = null;
  let mainCrEntryId: number | null = null;
  const toDeleteIds: number[] = [];
  const freightCrCandidatesPatch: number[] = [];
  for (const entry of existingEntries) {
    const acctId = entry.ledgerAccountId as number | null;
    const isDebit = isDebitOnly(entry);
    const isCredit = isCreditOnly(entry);
    const matchesCreditAcctIdFreight = () => isCredit && acctId === newFreightParentAccountId;
    const matchesDebitPurchasesEntryId = () => isDebit && purchasesEntryId === null;
    const matchesCreditMainCrEntry = () => isCredit && mainCrEntryId === null;
    if (matchesCreditAcctIdFreight()) {
      freightCrCandidatesPatch.push(entry.id);
    } else if (matchesDebitPurchasesEntryId()) {
      purchasesEntryId = entry.id; // first DR = purchases
    } else if (matchesCreditMainCrEntry()) {
      mainCrEntryId = entry.id; // first non-freight CR = supplier payable
    } else {
      toDeleteIds.push(entry.id); // extras — delete
    }
  }
  const freightCrEntryId: number | null = freightCrCandidatesPatch[0] ?? null;
  toDeleteIds.push(...freightCrCandidatesPatch.slice(1));
  if (toDeleteIds.length > 0) {
    await tx.delete(voucherEntries).where(inArray(voucherEntries.id, toDeleteIds));
  }

  // Update purchases DR to full gross amount (goods + freight)
  if (purchasesEntryId !== null) {
    await tx
      .update(voucherEntries)
      .set(usdLineAmounts(moneyString(newGrandTotal), 0))
      .where(eq(voucherEntries.id, purchasesEntryId));
  }

  // Update main CR to goods-only amount (supplier payable)
  if (mainCrEntryId !== null) {
    await tx
      .update(voucherEntries)
      .set(usdLineAmounts(0, moneyString(supplierTotal)))
      .where(eq(voucherEntries.id, mainCrEntryId));
  }

  // Update or insert freight CR entry pointing at freightParentAccountId
  if (freightCrEntryId !== null) {
    await tx
      .update(voucherEntries)
      .set({
        ...usdLineAmounts(0, moneyString(newFreight)),
        ledgerAccountId: newFreightParentAccountId,
        narration: _freightNarration,
      })
      .where(eq(voucherEntries.id, freightCrEntryId));
  } else {
    await tx.insert(voucherEntries).values({
      voucherId: poVoucherId,
      ledgerAccountId: newFreightParentAccountId,
      ...usdLineAmounts(0, moneyString(newFreight)),
      narration: _freightNarration,
    });
  }
}

type VoucherRebuildInput = {
  newFreightParentAccountId: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["newFreightParentAccountId"];
  tx: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["tx"];
  newGrandTotal: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["newGrandTotal"];
  supplierTotal: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["supplierTotal"];
  newFreight: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["newFreight"];
  _freightNarration: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: LockedPurchaseOrderUpdateResult["_pfParentId"];
    _isSameCompanyOrNoInterco: LockedPurchaseOrderUpdateResult["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: LockedPurchaseOrderUpdateResult["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["_freightNarration"];
  poVoucherId: number;
};
