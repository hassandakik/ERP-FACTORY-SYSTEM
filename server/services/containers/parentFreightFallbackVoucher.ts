import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { usdLineAmounts } from "../factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../factory/factoryVoucherCorrection";

/** Re-amounts an existing PARENT-FREIGHT voucher (phase 22 C: an audited open-period edit, refused with 409 in a closed period). */
export async function resyncParentFreightVoucherTx(
  tx: DbTransaction,
  {
    voucherId,
    freightAccountId,
    parentCompanyId,
    freightAmtStr,
    nums,
    containerNumber,
  }: {
    voucherId: number;
    freightAccountId: number;
    parentCompanyId: number;
    freightAmtStr: string;
    nums: string[];
    containerNumber: string | undefined;
  }
) {
  await editPostedFactoryVoucherTx(
    tx,
    {
      companyId: parentCompanyId,
      voucherIds: [voucherId],
      reason: "parent-freight-journal-resync",
    },
    async () => {
      await tx.update(vouchers).set({ totalAmount: freightAmtStr }).where(eq(vouchers.id, voucherId));
      const fbEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
      for (const fe of fbEntries) {
        if (toMoney(fe.debitAmount).greaterThan(0)) {
          await tx.update(voucherEntries).set(usdLineAmounts(freightAmtStr, 0)).where(eq(voucherEntries.id, fe.id));
        } else if (toMoney(fe.creditAmount).greaterThan(0)) {
          await tx
            .update(voucherEntries)
            .set({
              ...usdLineAmounts(0, freightAmtStr),
              ledgerAccountId: freightAccountId,
              narration: `Freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`,
            })
            .where(eq(voucherEntries.id, fe.id));
        }
      }
    }
  );
}
