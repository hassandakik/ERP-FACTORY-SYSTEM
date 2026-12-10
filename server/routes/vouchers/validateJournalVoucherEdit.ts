// Extracted from ./voucherJournalRoutes.ts
import { assertLockedZmwVoucherEdit } from "../../services/accounting/zambiaVoucherRatePolicy";
import { db } from "../../db";
import { assertNotIntercompanyTransferLeg } from "../../services/accounting/intercompanyTransferLegGuard";
import { logger } from "../../lib/logger";
import { RequestRefusal } from "../../lib/requestRefusal";
import { vouchers } from "@shared/schema";
import { eq, and } from "drizzle-orm";

/** The PATCH /api/vouchers/:id/journal body fields this step reads. */
export interface JournalVoucherEditBody {
  voucherDate?: string | null;
  entries?: unknown;
  notes?: string | null;
  optional?: boolean;
  currency?: string | null;
  exchangeRate?: string | number | null;
  effectiveDate?: string | null;
  mainAccountId?: unknown;
  mainAccountType?: unknown;
}

/**
 * Parse and pre-check a journal voucher edit. Throws RequestRefusal (400/404) for
 * a bad request, IntercompanyTransferLegEditRefused (409) for an intercompany leg,
 * and the ZMW lock policy's error for a locked Kwacha voucher.
 */
export async function validateJournalVoucherEdit<Body extends JournalVoucherEditBody>(input: {
  userId: string | undefined;
  companyId: number | undefined;
  voucherIdParam: string;
  body: Body;
}) {
  logger.info("journal voucher update started", {
    module: "vouchers",
    action: "updateJournal",
    userId: input.userId,
    companyId: input.companyId,
  });
  const voucherId = parseInt(input.voucherIdParam);
  if (isNaN(voucherId)) throw new RequestRefusal(400, { message: "Invalid voucher ID" });

  const companyId = input.companyId;
  if (!companyId) throw new RequestRefusal(400, { message: "No company selected" });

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
  } = input.body;

  // Validate required fields
  if (!voucherDate || !entries || !Array.isArray(entries) || entries.length === 0) {
    throw new RequestRefusal(400, { message: "Missing required fields" });
  }
  const lines = entries as Body["entries"] & unknown[];

  // Phase 19 C (MC-2): an intercompany transfer leg (a Payment, Receipt or
  // draft journal reaching this legacy editor) is not edited here (409): the
  // transfer is deleted (both legs) and recorded again. This editor used to
  // rescale the other company's voucher after commit, outside a transaction.
  await assertNotIntercompanyTransferLeg(voucherId);

  // Determine voucher currency and rate for the PATCH handler.
  // currency/exchangeRate may not be sent on a PATCH (preserve existing values).
  const [priorVoucher] = await db
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .limit(1);
  if (!priorVoucher) throw new RequestRefusal(404, { message: "Voucher not found" });
  assertLockedZmwVoucherEdit(priorVoucher, { voucherDate, currency, exchangeRate });
  return {
    voucherId,
    voucherDate,
    entries: lines,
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
