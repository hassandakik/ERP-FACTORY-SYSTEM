// Extracted from ./voucherJournalRoutes.ts
import { assertLockedZmwVoucherEdit } from "../../services/accounting/zambiaVoucherRatePolicy";
import { db } from "../../db";
import {
  assertNotIntercompanyTransferLeg,
  sendIntercompanyTransferLegRefusal,
} from "../../services/accounting/intercompanyTransferLegGuard";
import { logger } from "../../lib/logger";
import { vouchers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import type { Request, Response } from "express";

export async function handlePatchVouchersIdJournalStep1(
  _uid: string | undefined,
  _cid: number | undefined,
  req: Request,
  res: Response
) {
  logger.info("journal voucher update started", {
    module: "vouchers",
    action: "updateJournal",
    userId: _uid,
    companyId: _cid,
  });
  const voucherId = parseInt(req.params.id);
  if (isNaN(voucherId)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid voucher ID" }) };
  }

  if (!req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  }

  const {
    voucherDate,
    entries,
    notes,
    optional,
    currency,
    exchangeRate,
    effectiveDate,
    mainAccountId: mainAccountIdPatch,
    mainAccountType: mainAccountTypePatch,
  } = req.body;

  // Validate required fields
  if (!voucherDate || !entries || !Array.isArray(entries) || entries.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "Missing required fields" }) };
  }

  // Phase 19 C (MC-2): an intercompany transfer leg (a Payment, Receipt or
  // draft journal reaching this legacy editor) is not edited here (409): the
  // transfer is deleted (both legs) and recorded again. This editor used to
  // rescale the other company's voucher after commit, outside a transaction.
  try {
    await assertNotIntercompanyTransferLeg(voucherId);
  } catch (legError: unknown) {
    if (sendIntercompanyTransferLegRefusal(res, legError)) return { done: true as const, value: undefined };
    throw legError;
  }

  // Determine voucher currency and rate for the PATCH handler.
  // currency/exchangeRate may not be sent on a PATCH (preserve existing values).
  const [priorVoucher] = await db
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, req.session.currentCompanyId!)))
    .limit(1);
  if (!priorVoucher) return { done: true as const, value: res.status(404).json({ message: "Voucher not found" }) };
  assertLockedZmwVoucherEdit(priorVoucher, { voucherDate, currency, exchangeRate });
  return {
    done: false as const,
    voucherId,
    voucherDate,
    entries,
    notes,
    optional,
    currency,
    exchangeRate,
    effectiveDate,
    mainAccountIdPatch,
    mainAccountTypePatch,
    priorVoucher,
  };
}
