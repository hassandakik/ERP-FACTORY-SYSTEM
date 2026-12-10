// Extracted from ./with-entries.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  assertLockedZmwVoucherEdit,
  assertResolvedZmwVoucherEntriesTx,
} from "../../../services/accounting/zambia/zambiaVoucherRatePolicy";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { assertNotIntercompanyTransferLeg } from "../../../services/accounting/intercompanyTransferLegGuard";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { voucherTypeRequiresBalance } from "../../../services/accounting/voucher/voucherEntryReplacement";
import { stockVoucherTypeRefusal } from "../../../services/accounting/stockVoucherTypes";
import { RequestRefusal } from "../../../lib/requestRefusal";
/** The body fields read here; the route passes its validated body (updateVoucherWithEntriesInput). */
export interface VoucherWithEntriesUpdateBody {
  voucher?: VoucherWithEntriesHeaderEdit;
  entries?: unknown;
}

export interface VoucherWithEntriesHeaderEdit {
  voucherType?: string;
  voucherDate?: string;
  currency?: string;
  exchangeRate?: unknown;
  locationId?: number | null;
}

export interface VoucherWithEntriesUpdateRequest<Body extends VoucherWithEntriesUpdateBody> {
  voucherIdParam: string;
  /** The session's current company; the voucher must belong to it. */
  companyId: number | undefined;
  /** The session's current role. */
  role: string | null | undefined;
  body: Body;
}

/**
 * Parse and authorize a with-entries voucher edit. Throws RequestRefusal (400/403/404)
 * with the exact old body, IntercompanyTransferLegEditRefused (409) for a transfer
 * leg, and the ZMW policy errors for a locked Kwacha voucher.
 */
export async function validateVoucherWithEntriesUpdate<Body extends VoucherWithEntriesUpdateBody>(
  request: VoucherWithEntriesUpdateRequest<Body>
) {
  const id = parseInt(request.voucherIdParam);
  if (isNaN(id)) {
    throw new RequestRefusal(400, { message: "Invalid voucher ID" });
  }

  const { voucher, entries } = request.body as { voucher: Body["voucher"]; entries: Body["entries"] };

  if (!voucher || !entries || !Array.isArray(entries) || entries.length === 0) {
    throw new RequestRefusal(400, { message: "Voucher and entries are required" });
  }

  const existingVoucher = await storage.getVoucherById(id);
  if (!existingVoucher) throw new RequestRefusal(404, { message: "Voucher not found" });
  const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
  if (blockedVoucherReason) {
    throw new RequestRefusal(403, { message: blockedVoucherReason });
  }
  if (existingVoucher.companyId !== request.companyId) {
    throw new RequestRefusal(403, { message: "Access denied: Voucher belongs to a different company" });
  }
  // No edit may silently change an already-posted Kwacha voucher's
  // original currency, accounting date, or historical rate.
  assertLockedZmwVoucherEdit(existingVoucher, voucher);
  if (existingVoucher.currency === "ZMW") {
    await db.transaction(async (tx) => {
      const originalLines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, id));
      await assertResolvedZmwVoucherEntriesTx(tx, existingVoucher.companyId, originalLines);
    });
  }
  // Phase 19 C (MC-2): an intercompany transfer leg is not edited here (409);
  // the transfer is deleted (both legs) and recorded again. This editor used
  // to rescale the other company's voucher after commit, outside a
  // transaction, debit/credit only, with any failure hidden.
  await assertNotIntercompanyTransferLeg(id);

  const userRole = request.role;
  if (!userRole) throw new RequestRefusal(403, { message: "User role not found" });
  if (!hasRolePermission(userRole, "company.privileged")) {
    if (hasRolePermission(userRole, "company.manager")) {
      const existingDate = new Date(existingVoucher.voucherDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      existingDate.setHours(0, 0, 0, 0);
      if (existingDate.getTime() !== today.getTime()) {
        throw new RequestRefusal(403, { message: "Managers can only edit today's vouchers" });
      }
    } else {
      throw new RequestRefusal(403, { message: "Insufficient permissions to edit vouchers" });
    }
  }

  // A balanced-type voucher (Journal, Payment, Sales, ...) cannot be re-typed to
  // a one-sided stock type ("Transfer", "Mixed", ...) that is exempt from the
  // balance rule: that let an edit save unbalanced lines on what was a Journal
  // (wave 9 ledger safety). Changes within the same class keep working, and a
  // change to a balanced type is validated with the balanced rule below.
  const nextVoucherType = voucher.voucherType ?? existingVoucher.voucherType;
  // Wave 12: stock adjustment vouchers are edited only through PUT /api/stock-adjustments/:id,
  // and no voucher may be re-typed to or from a stock adjustment type here.
  const stockTypeRefusal = stockVoucherTypeRefusal(existingVoucher.voucherType, nextVoucherType);
  if (stockTypeRefusal) throw new RequestRefusal(stockTypeRefusal.status, stockTypeRefusal.body);
  if (
    nextVoucherType !== existingVoucher.voucherType &&
    voucherTypeRequiresBalance(existingVoucher.voucherType) &&
    !voucherTypeRequiresBalance(nextVoucherType)
  ) {
    throw new RequestRefusal(400, {
      message: "A balanced voucher cannot be changed to a voucher type that is exempt from balancing",
    });
  }
  return { id, voucher, entries, existingVoucher, nextVoucherType };
}
