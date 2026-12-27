import { identifyFreightEntries, classifyParentEntries } from "../identifyFreightEntries";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { differsByMoreThanTolerance as differs } from "../../../services/containers/updateIntercoParentVoucherAmount";
import {
  isCreditOnlyEntry as isCreditOnly,
  isDebitOnlyEntry as isDebitOnly,
} from "../../../services/containers/containerHelpers";
import { moneyString, toMoney } from "../../../lib/money";
import { usdLineAmounts } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../../services/factory/factoryVoucherCorrection";
import type { ResyncPoVoucherCostingArgs } from "./costingVoucherResyncTypes";
import { defined } from "@shared/defined";
import {
  deleteVoucherEntriesTx,
  insertVoucherEntriesTx,
  updateVoucherEntryTx,
} from "../../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import {
  freightNarration,
  needsFreightRepair,
  repairOwnFreight,
} from "../../../services/containers/accounting/purchaseOrderFreightRepair";

export async function resyncPoVoucherCosting(args: ResyncPoVoucherCostingArgs) {
  const {
    po,
    hasParentFreight,
    isSameCompanyPo,
    poFreightParentAccountId,
    poFreight,
    grossTotal,
    hasOwnFreight,
    expectedLocalTotal,
    req,
    intercoTotal,
    poCounts,
  } = args;
  if (po.voucherId) {
    const narration = freightNarration(args);
    const [localVoucher] = await db
      .select({ id: vouchers.id, totalAmount: vouchers.totalAmount })
      .from(vouchers)
      .where(eq(vouchers.id, po.voucherId))
      .limit(1);

    if (localVoucher) {
      const currentLocalTotal = toMoney(localVoucher.totalAmount);
      const entries = await db.select().from(voucherEntries).where(eq(voucherEntries.voucherId, po.voucherId));

      const freightEntryMissing = needsFreightRepair(args, entries);
      const localMismatch = differs(currentLocalTotal, expectedLocalTotal) || freightEntryMissing;

      if (localMismatch) {
        logger.info(
          `[SyncAll] PO ${po.poNumber}: local voucher #${po.voucherId} ${currentLocalTotal.toString()} → ${expectedLocalTotal.toString()}`
        );
        const poVoucherId = po.voucherId;
        // Phase 22 (C), G4/PE9: an audited in-place edit of the posted
        // purchase voucher; a voucher in a closed period is refused (409:
        // reverse and re-post) and reported for this PO in `errors`.
        await db.transaction((tx) =>
          editPostedFactoryVoucherTx(
            tx,
            {
              companyId: po.companyId,
              voucherIds: [poVoucherId],
              reason: "containers-sync-all-vouchers",
              actor: { userId: req.session.userId, username: req.session.username },
            },
            async () => {
              await tx
                .update(vouchers)
                .set({ totalAmount: moneyString(expectedLocalTotal) })
                .where(eq(vouchers.id, poVoucherId));

              if (hasParentFreight) {
                const syncPurchaseAccounts = async () => {
                  if (isSameCompanyPo) {
                    // Same-company: embed freight into the PO voucher.
                    // User pays freight themselves — freight account is a payable (CR).
                    //   DR Purchases (grossTotal — goods + freight)
                    //   CR (supplier/payable entry) (intercoTotal — goods only)
                    //   CR freightParentAccountId (freight)
                    const { purchasesEntryId, mainCrEntryId, toDeleteIds, freightCrEntryId } = identifyFreightEntries(
                      entries,
                      poFreightParentAccountId
                    );
                    if (toDeleteIds.length > 0) await deleteVoucherEntriesTx(tx, toDeleteIds);
                    if (purchasesEntryId !== null)
                      await updateVoucherEntryTx(tx, purchasesEntryId, usdLineAmounts(moneyString(grossTotal), 0));
                    if (mainCrEntryId !== null)
                      await updateVoucherEntryTx(tx, mainCrEntryId, usdLineAmounts(0, moneyString(intercoTotal)));
                    const _syncAllFreightNarration = narration;
                    if (freightCrEntryId !== null) {
                      await updateVoucherEntryTx(tx, freightCrEntryId, {
                        ...usdLineAmounts(0, moneyString(poFreight)),
                        ledgerAccountId: defined(poFreightParentAccountId, "parent freight account"),
                        narration: _syncAllFreightNarration,
                      });
                    } else {
                      await insertVoucherEntriesTx(tx, {
                        voucherId: poVoucherId,
                        ledgerAccountId: defined(poFreightParentAccountId, "parent freight account"),
                        ...usdLineAmounts(0, moneyString(poFreight)),
                        narration: _syncAllFreightNarration,
                      });
                    }
                    poCounts.updatedFreightVouchers++;
                  } else {
                    // Interco: delete-and-rebuild approach.
                    //   DR Purchases (intercoTotal — goods)
                    //   DR Purchases (freight — same account)
                    //   CR parentCreditAccount (grossTotal)
                    const loadChildAccounts = async () => {
                      const childSettings = await storage.getCompanySettings(po.companyId);
                      const parentCreditAcctId = childSettings?.parentCreditAccountId ?? null;

                      const { parentCreditEntryId, purchasesAcctId, toDeleteIds } = classifyParentEntries(
                        entries,
                        parentCreditAcctId,
                        poFreightParentAccountId
                      );

                      if (toDeleteIds.length > 0) {
                        await deleteVoucherEntriesTx(tx, toDeleteIds);
                      }

                      if (parentCreditEntryId !== null) {
                        await updateVoucherEntryTx(tx, parentCreditEntryId, usdLineAmounts(0, moneyString(grossTotal)));
                      } else if (parentCreditAcctId) {
                        await insertVoucherEntriesTx(tx, {
                          voucherId: poVoucherId,
                          ledgerAccountId: parentCreditAcctId,
                          ...usdLineAmounts(0, moneyString(grossTotal)),
                          narration: `PO ${po.poNumber} - Credit to parent`,
                        });
                      }

                      if (purchasesAcctId) {
                        await insertVoucherEntriesTx(tx, [
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: purchasesAcctId,
                            ...usdLineAmounts(moneyString(intercoTotal), 0),
                            narration: `${po.poNumber}`,
                          },
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: purchasesAcctId,
                            ...usdLineAmounts(moneyString(poFreight), 0),
                            narration: narration,
                          },
                        ]);
                      }
                    };
                    await loadChildAccounts();
                  }
                };
                await syncPurchaseAccounts(); // end interco branch
              } else if (hasOwnFreight) {
                await repairOwnFreight(tx, args, entries, poVoucherId);
              } else {
                // Standard supplier-paid freight: all entries → expectedLocalTotal
                const isSupplierDebit = (entry: (typeof entries)[number]) => {
                  if (isDebitOnly(entry)) return true;
                  if (isCreditOnly(entry)) return false;
                  return !entry.supplierId;
                };
                for (const entry of entries) {
                  const isDebit = isSupplierDebit(entry);
                  if (isDebit) {
                    await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(moneyString(expectedLocalTotal), 0));
                  } else {
                    await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(0, moneyString(expectedLocalTotal)));
                  }
                }
              }
            }
          )
        );
        poCounts.updatedLocalVouchers++;
      }
    }
  }
}
