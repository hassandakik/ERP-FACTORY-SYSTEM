// Extracted from ./with-entries.ts
import { db } from "../../../db";
import { assertVoucherEditableTx } from "../../../services/accounting/voucherCorrection";
import { voucherEntries } from "@shared/schema";
import { moveSalesVoucherInventoryLocation } from "./salesLocationInventoryEvidence";
import {
  assertSaleRedateAllowed,
  SaleDateCrossesCutoverError,
} from "../../../services/accounting/perpetualInventory/saleCogs";
import type { Response, Request } from "express";
import type { handlePutVouchersIdWithEntriesStep1 } from "./handlePutVouchersIdWithEntriesStep1";

export async function handlePutVouchersIdWithEntriesStep2(
  {
    existingVoucher,
    voucher,
    id,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handlePutVouchersIdWithEntriesStep1>>, { done: false }>,
    "existingVoucher" | "voucher" | "id"
  >,
  res: Response,
  req: Request
) {
  const createdEntries: (typeof voucherEntries.$inferSelect)[] = [];

  const oldLocationId = existingVoucher.locationId;
  const newLocationId = voucher.locationId !== undefined ? voucher.locationId : oldLocationId;
  const locationChanged = oldLocationId !== newLocationId;

  // Phase 22 (B): the correction policy refuses first (closed period, reversed
  // voucher), before the location move below commits on its own.
  await db.transaction((tx) =>
    assertVoucherEditableTx(tx, id, {
      companyId: existingVoucher.companyId,
      newVoucherDate: voucher.voucherDate ?? null,
    })
  );

  // Wave 15 (M5): refused before anything moves (the location move below commits on its own).
  try {
    await assertSaleRedateAllowed(db, {
      companyId: existingVoucher.companyId,
      saleVoucherId: id,
      voucherType: existingVoucher.voucherType,
      oldDate: existingVoucher.voucherDate,
      newDate: voucher.voucherDate,
    });
  } catch (redateError: unknown) {
    if (!(redateError instanceof SaleDateCrossesCutoverError)) throw redateError;
    return {
      done: true as const,
      value: res
        .status(409)
        .json({ code: redateError.code, message: redateError.message, effectiveFrom: redateError.effectiveFrom }),
    };
  }

  if (existingVoucher.voucherType === "Sales" && locationChanged && oldLocationId && newLocationId) {
    await db.transaction(async (tx) => {
      await moveSalesVoucherInventoryLocation(tx, existingVoucher, oldLocationId, newLocationId, {
        username: req.session.username,
        reason: `Move sales voucher ${existingVoucher.voucherNumber} from location ${oldLocationId} to ${newLocationId}`,
      });
    });
  }
  return { done: false as const, createdEntries };
}
