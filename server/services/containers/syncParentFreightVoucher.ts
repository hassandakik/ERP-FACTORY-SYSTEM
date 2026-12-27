import { db } from "../../db";
import { editPostedFactoryVoucherTx } from "../factory/factoryVoucherCorrection";
import {
  deleteVoucherEntriesTx,
  updateVoucherEntryTx,
  insertVoucherEntriesTx,
} from "../accounting/voucher-entry-writes/voucherEntryWrites";
import { usdLineAmounts } from "../factory/factory-voucher-posting/factoryVoucherPosting";
import { vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { Decimal } from "decimal.js";

interface SyncParentFreightVoucherInput {
  po: { companyId: number; poNumber: string };
  poVoucherId: number;
  toDeleteIds: number[];
  purchasesEntryId: number | null;
  poGrossTotal: Decimal;
  mainCrEntryId: number | null;
  poSupplierTotal: Decimal;
  poContainerRow: { containerNumber: string } | undefined;
  freightCrEntryId: number;
  poFreightAmt: Decimal;
  freightParentAcctId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function syncParentFreightVoucher({
  po,
  poVoucherId,
  toDeleteIds,
  purchasesEntryId,
  poGrossTotal,
  mainCrEntryId,
  poSupplierTotal,
  poContainerRow,
  freightCrEntryId,
  poFreightAmt,
  freightParentAcctId,
  sessionUserId,
  sessionUsername,
}: SyncParentFreightVoucherInput) {
  return db.transaction((tx) =>
    editPostedFactoryVoucherTx(
      tx,
      {
        companyId: po.companyId,
        voucherIds: [poVoucherId],
        reason: "purchase-order-sync-parent-voucher",
        actor: { userId: sessionUserId, username: sessionUsername },
      },
      async () => {
        if (toDeleteIds.length > 0) await deleteVoucherEntriesTx(tx, toDeleteIds);
        if (purchasesEntryId !== null)
          await updateVoucherEntryTx(tx, purchasesEntryId, usdLineAmounts(poGrossTotal.toFixed(2), 0));
        if (mainCrEntryId !== null)
          await updateVoucherEntryTx(tx, mainCrEntryId, usdLineAmounts(0, poSupplierTotal.toFixed(2)));
        const _syncBtnFreightNarration = `Freight - ${po.poNumber}${poContainerRow?.containerNumber ? ` (${poContainerRow.containerNumber})` : ""}`;
        if (freightCrEntryId !== null) {
          await updateVoucherEntryTx(tx, freightCrEntryId, {
            ...usdLineAmounts(0, poFreightAmt.toFixed(2)),
            ledgerAccountId: freightParentAcctId,
            narration: _syncBtnFreightNarration,
          });
        } else {
          await insertVoucherEntriesTx(tx, {
            voucherId: poVoucherId,
            ledgerAccountId: freightParentAcctId,
            ...usdLineAmounts(0, poFreightAmt.toFixed(2)),
            narration: _syncBtnFreightNarration,
          });
        }
        await tx
          .update(vouchers)
          .set({ totalAmount: poGrossTotal.toFixed(2) })
          .where(eq(vouchers.id, poVoucherId));
      }
    )
  );
}
