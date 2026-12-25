// Extracted from ./with-entries.ts
import { db } from "../../../db";
import { assertVoucherEditableTx } from "../../../services/accounting/voucherCorrection";
import type { EditVersionCheck } from "../../../services/accounting/voucher/assertEditVersion";
import { moveSalesVoucherInventoryLocation } from "./salesLocationInventoryEvidence";
import {
  assertSaleRedateAllowed,
  SaleDateCrossesCutoverError,
} from "../../../services/accounting/perpetualInventory/saleCogs";
import { RequestRefusal } from "../../../lib/requestRefusal";
import type { vouchers } from "@shared/schema";
import type { VoucherWithEntriesHeaderEdit } from "./validateVoucherWithEntriesUpdate";

export interface VoucherWithEntriesCorrectionInput {
  id: number;
  existingVoucher: typeof vouchers.$inferSelect;
  voucher: VoucherWithEntriesHeaderEdit;
  /** Recorded on the sales location move. */
  username: string | undefined;
  expectedVersion: string | undefined;
}

/**
 * Refuse an edit the correction policy or the sale cut-over forbids (throws; a
 * cut-over crossing is a RequestRefusal 409), then move a sales voucher's stock
 * when its location changes (commits on its own, as before).
 */
export async function guardVoucherWithEntriesCorrection({
  existingVoucher,
  voucher,
  id,
  username,
  expectedVersion,
}: VoucherWithEntriesCorrectionInput): Promise<{ versionCheck: EditVersionCheck | undefined }> {
  const versionCheck: EditVersionCheck = { expectedVersion, route: "PUT /api/vouchers/:id/with-entries" };
  const oldLocationId = existingVoucher.locationId;
  const newLocationId = voucher.locationId !== undefined ? voucher.locationId : oldLocationId;
  const locationChanged = oldLocationId !== newLocationId;

  // Phase 22 (B): the correction policy refuses first (closed period, reversed
  // voucher), before the location move below commits on its own.
  await db.transaction((tx) =>
    assertVoucherEditableTx(tx, id, {
      companyId: existingVoucher.companyId,
      newVoucherDate: voucher.voucherDate ?? null,
      versionCheck,
    })
  );

  // Wave 15 (M5): refused before anything moves (the location move below commits on its own).
  try {
    await assertSaleRedateAllowed(db, {
      companyId: existingVoucher.companyId,
      saleVoucherId: id,
      voucherType: existingVoucher.voucherType,
      oldDate: existingVoucher.voucherDate,
      newDate: voucher.voucherDate ?? "", // no new date: nothing to check, as before
    });
  } catch (redateError: unknown) {
    if (!(redateError instanceof SaleDateCrossesCutoverError)) throw redateError;
    throw new RequestRefusal(409, {
      code: redateError.code,
      message: redateError.message,
      effectiveFrom: redateError.effectiveFrom,
    });
  }

  if (existingVoucher.voucherType === "Sales" && locationChanged && oldLocationId && newLocationId) {
    await db.transaction(async (tx) => {
      await moveSalesVoucherInventoryLocation(tx, existingVoucher, oldLocationId, newLocationId, {
        username,
        reason: `Move sales voucher ${existingVoucher.voucherNumber} from location ${oldLocationId} to ${newLocationId}`,
      });
    });
    // The move itself may have changed the version, so it is not checked again.
    return { versionCheck: undefined };
  }
  // Without a version there is nothing left to check (it was logged above).
  return { versionCheck: expectedVersion === undefined ? undefined : versionCheck };
}
