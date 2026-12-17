// Extracted from ./containerFreightWriteRoutes.ts: purchase voucher resync stage.
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { voucherEntries } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import {
  differsByMoreThanTolerance as differs,
  isCreditOnlyEntry as isCreditOnly,
  isDebitOnlyEntry as isDebitOnly,
} from "./containerHelpers";
import { moneyString, toMoney } from "../../lib/money";
import { usdLineAmounts } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../services/factory/factoryVoucherCorrection";
import type { Request } from "express";
import type { DbTransaction } from "../../db";
import {
  updatePurchaseOrderVoucherTotal,
  type ContainerFreightWriteRoutesStepResult,
  type LockedPurchaseOrderUpdateResult,
} from "./updatePurchaseOrderVoucherTotal";
import { rebuildPurchaseOrderVoucherEntries } from "./rebuildPurchaseOrderVoucherEntries";

export async function resyncPurchaseOrderVoucher({
  existingPO,
  voucherTotalMismatch,
  newLocalVoucherTotal,
  oldLocalVoucherTotal,
  freightPaidByChanged,
  freightOwnAccountChanged,
  freightParentVoucherNeedsUpdate,
  tx,
  req,
  newHasParentFreight,
  newFreightParentAccountId,
  _pfParentId,
  _isSameCompanyOrNoInterco,
  newFreight,
  newGrandTotal,
  supplierTotal,
  _freightNarration,
  newHasOwnFreight,
  newFreightOwnAccountId,
}: {
  existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
  voucherTotalMismatch: LockedPurchaseOrderUpdateResult["voucherTotalMismatch"];
  newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
  oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
  freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
  freightOwnAccountChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightOwnAccountChanged"];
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
}) {
  // Update the purchase voucher linked to the PO
  if (
    existingPO.voucherId &&
    (voucherTotalMismatch ||
      differs(newLocalVoucherTotal, oldLocalVoucherTotal) ||
      freightPaidByChanged ||
      freightOwnAccountChanged ||
      freightParentVoucherNeedsUpdate)
  ) {
    const poVoucherId = existingPO.voucherId;
    // Phase 22 (C), G4/PE9: an in-place edit of the posted purchase
    // voucher — refused (409, reverse and re-post) in a closed period,
    // audited before/after in this transaction otherwise. Every amount
    // column of a changed line is written (usdLineAmounts).
    await editPostedFactoryVoucherTx(
      tx,
      {
        companyId: existingPO.companyId,
        voucherIds: [poVoucherId],
        reason: "purchase-order-voucher-resync",
        actor: { userId: req.session.userId, username: req.session.username },
      },
      async () => {
        const purchaseOrderVoucherTotalResult = await updatePurchaseOrderVoucherTotal(
          tx,
          newLocalVoucherTotal,
          poVoucherId
        );
        const { existingEntries } = purchaseOrderVoucherTotalResult;

        if (newHasParentFreight && newFreightParentAccountId) {
          logger.info(
            `[PO-PATCH charges] Freight posting: PO=${existingPO.poNumber} company=${existingPO.companyId} freightAcct=${newFreightParentAccountId} parentCoId=${_pfParentId} sameCompany=${_isSameCompanyOrNoInterco} freightAmt=${newFreight}`
          );

          if (_isSameCompanyOrNoInterco) {
            return await rebuildPurchaseOrderVoucherEntries(
              { existingEntries },
              newFreightParentAccountId,
              tx,
              newGrandTotal,
              supplierTotal,
              newFreight,
              _freightNarration,
              poVoucherId
            );
          } else {
            // ── Interco parent freight (subsidiary → parent company) ────────────
            // Child's voucher never references freightParentAccountId directly.
            // Structure:
            //   DR Purchases (supplierTotal — goods)
            //   DR Purchases (newFreight — freight, same purchases account)
            //   CR parentCreditAccountId (newGrandTotal — full intercompany payable)
            //
            // Strategy: keep the parentCredit CR, delete everything else, rebuild DRs.
            const childSettings = await storage.getCompanySettings(existingPO.companyId);
            const parentCreditAcctId = childSettings?.parentCreditAccountId ?? null;

            const { parentCreditEntryId, purchasesAcctId, toDeleteIds } = classifyParentEntries(
              existingEntries,
              parentCreditAcctId,
              newFreightParentAccountId
            );
            if (toDeleteIds.length > 0) {
              await tx.delete(voucherEntries).where(inArray(voucherEntries.id, toDeleteIds));
            }

            if (parentCreditEntryId !== null) {
              await tx
                .update(voucherEntries)
                .set(usdLineAmounts(0, moneyString(newGrandTotal)))
                .where(eq(voucherEntries.id, parentCreditEntryId));
            } else if (parentCreditAcctId) {
              await tx.insert(voucherEntries).values({
                voucherId: poVoucherId,
                ledgerAccountId: parentCreditAcctId,
                ...usdLineAmounts(0, moneyString(newGrandTotal)),
                narration: `PO ${existingPO.poNumber} - Credit to parent`,
              });
            }

            if (purchasesAcctId) {
              await tx.insert(voucherEntries).values([
                {
                  voucherId: poVoucherId,
                  ledgerAccountId: purchasesAcctId,
                  ...usdLineAmounts(moneyString(supplierTotal), 0),
                  narration: `${existingPO.poNumber}`,
                },
                {
                  voucherId: poVoucherId,
                  ledgerAccountId: purchasesAcctId,
                  ...usdLineAmounts(moneyString(newFreight), 0),
                  narration: _freightNarration,
                },
              ]);
            }
          }
        } else if (newHasOwnFreight && newFreightOwnAccountId) {
          // Own-paid freight: split inside purchase voucher
          //   DR Purchases (supplierTotal) + DR FreightOwn (newFreight)
          //   CR Supplier (supplierTotal)  + CR FreightOwn (newFreight)
          let purchasesAcctId: number | null = null;
          let freightCrFound = false;
          for (const entry of existingEntries) {
            const isDebit = isDebitOnly(entry);
            const isCredit = isCreditOnly(entry);
            if (isDebit) {
              if (!purchasesAcctId) purchasesAcctId = entry.ledgerAccountId ?? null;
              if (entry.ledgerAccountId !== newFreightOwnAccountId) {
                await tx
                  .update(voucherEntries)
                  .set(usdLineAmounts(moneyString(supplierTotal), 0))
                  .where(eq(voucherEntries.id, entry.id));
              } else {
                // Existing freight DR entry — keep/update
                await tx
                  .update(voucherEntries)
                  .set(usdLineAmounts(moneyString(newFreight), 0))
                  .where(eq(voucherEntries.id, entry.id));
              }
            } else if (isCredit) {
              if (entry.ledgerAccountId === newFreightOwnAccountId) {
                freightCrFound = true;
                await tx
                  .update(voucherEntries)
                  .set({
                    ...usdLineAmounts(0, moneyString(newFreight)),
                    ledgerAccountId: newFreightOwnAccountId,
                  })
                  .where(eq(voucherEntries.id, entry.id));
              } else {
                await tx
                  .update(voucherEntries)
                  .set(usdLineAmounts(0, moneyString(supplierTotal)))
                  .where(eq(voucherEntries.id, entry.id));
              }
            }
          }
          if (!freightCrFound && purchasesAcctId) {
            await tx.insert(voucherEntries).values([
              {
                voucherId: poVoucherId,
                ledgerAccountId: purchasesAcctId,
                ...usdLineAmounts(moneyString(newFreight), 0),
                narration: _freightNarration,
              },
              {
                voucherId: poVoucherId,
                ledgerAccountId: newFreightOwnAccountId,
                ...usdLineAmounts(0, moneyString(newFreight)),
                narration: _freightNarration,
              },
            ]);
          }
        } else {
          await restoreStandardEntries(tx, existingEntries, existingPO, newLocalVoucherTotal);
        }
      }
    );
  }
}

type ExistingEntries = Awaited<ReturnType<typeof updatePurchaseOrderVoucherTotal>>["existingEntries"];
type FreightUpdate = Extract<ContainerFreightWriteRoutesStepResult, { done: false }>;
function classifyParentEntries(
  existingEntries: ExistingEntries,
  parentCreditAcctId: number | null,
  newFreightParentAccountId: number
) {
  let parentCreditEntryId: number | null = null;
  let purchasesAcctId: number | null = null;
  const toDeleteIds: number[] = [];

  for (const entry of existingEntries) {
    const acctId = entry.ledgerAccountId;
    const isDebit = isDebitOnly(entry);
    const isCredit = isCreditOnly(entry);

    if (isCredit && acctId === parentCreditAcctId && parentCreditEntryId === null) {
      parentCreditEntryId = entry.id;
    } else {
      toDeleteIds.push(entry.id);
      if (isDebit && acctId !== newFreightParentAccountId && !purchasesAcctId) {
        purchasesAcctId = acctId;
      }
    }
  }

  return { parentCreditEntryId, purchasesAcctId, toDeleteIds };
}
async function restoreStandardEntries(
  tx: DbTransaction,
  existingEntries: ExistingEntries,
  existingPO: FreightUpdate["existingPO"],
  newLocalVoucherTotal: FreightUpdate["newLocalVoucherTotal"]
) {
  // Standard: all entries to newLocalVoucherTotal (no embedded freight)
  // If switching away from embedded freight, remove freight entries first
  const freightEntryIds = existingEntries
    .filter((e) => {
      const acct = e.ledgerAccountId;
      return acct === (existingPO.freightOwnAccountId ?? -1) || acct === (existingPO.freightParentAccountId ?? -1);
    })
    .map((e) => e.id);
  if (freightEntryIds.length > 0) {
    await tx.delete(voucherEntries).where(inArray(voucherEntries.id, freightEntryIds));
  }
  // Also remove the matching freight DR entries (identified by narration)
  const remainingEntries = existingEntries.filter((e) => !freightEntryIds.includes(e.id));
  for (const entry of remainingEntries) {
    if (toMoney(entry.debitAmount).gt(0)) {
      await tx
        .update(voucherEntries)
        .set(usdLineAmounts(moneyString(newLocalVoucherTotal), 0))
        .where(eq(voucherEntries.id, entry.id));
    } else if (toMoney(entry.creditAmount).gt(0)) {
      await tx
        .update(voucherEntries)
        .set(usdLineAmounts(0, moneyString(newLocalVoucherTotal)))
        .where(eq(voucherEntries.id, entry.id));
    }
  }
}
