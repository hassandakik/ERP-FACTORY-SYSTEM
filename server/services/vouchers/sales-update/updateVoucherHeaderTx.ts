// Extracted from ../../../routes/vouchers/sales-update/update.ts
import { vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { applyVoucherOptionalInventoryChange } from "../../../routes/vouchers/sales-update/optionalInventoryEvidence";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { redateSaleCogsTx } from "../../accounting/perpetualInventory/saleCogs";
import type { DbTransaction } from "../../../db";
import type { Request } from "express"; /** The columns a voucher edit may set, checked against the vouchers table. */
type VoucherUpdate = PgUpdateSetSource<typeof vouchers>;

export async function updateVoucherHeaderTx(
  tx: DbTransaction,
  req: Request,
  existingVoucher: typeof vouchers.$inferSelect
) {
  const id = existingVoucher.id;
  const voucherUpdates: VoucherUpdate = {};
  if (req.body.voucherDate !== undefined) voucherUpdates.voucherDate = req.body.voucherDate;
  if (req.body.description !== undefined) voucherUpdates.description = req.body.description;
  if (req.body.optional !== undefined) voucherUpdates.optional = req.body.optional;

  if (req.body.optional !== undefined && existingVoucher.optional !== req.body.optional) {
    await applyVoucherOptionalInventoryChange(tx, existingVoucher, req.body.optional, {
      username: req.session.username,
      reason: `${req.body.optional ? "Suspend" : "Activate"} voucher ${existingVoucher.voucherNumber}`,
    });
  }

  if (Object.keys(voucherUpdates).length > 0) {
    await tx.update(vouchers).set(voucherUpdates).where(eq(vouchers.id, id));
  }
  // Wave 15 (M5): a re-dated sale's COGS journal takes the new date.
  if (req.body.voucherDate !== undefined) {
    await redateSaleCogsTx(tx, {
      companyId: existingVoucher.companyId,
      saleVoucherId: id,
      voucherType: existingVoucher.voucherType,
      oldDate: existingVoucher.voucherDate,
      newDate: req.body.voucherDate,
    });
  }
}
