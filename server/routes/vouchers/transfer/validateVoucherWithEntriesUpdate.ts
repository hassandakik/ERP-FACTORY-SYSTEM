// Extracted from ./with-entries.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  assertLockedZmwVoucherEdit,
  assertResolvedZmwVoucherEntriesTx,
} from "../../../services/accounting/zambiaVoucherRatePolicy";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  assertNotIntercompanyTransferLeg,
  sendIntercompanyTransferLegRefusal,
} from "../../../services/accounting/intercompanyTransferLegGuard";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { voucherTypeRequiresBalance } from "../../../services/accounting/voucherEntryReplacement";
import { stockVoucherTypeRefusal } from "../../../services/accounting/stockVoucherTypes";
import type { Request, Response } from "express";

export async function validateVoucherWithEntriesUpdate(req: Request, res: Response) {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid voucher ID" }) };
  }

  const { voucher, entries } = req.body;

  if (!voucher || !entries || !Array.isArray(entries) || entries.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "Voucher and entries are required" }) };
  }

  const existingVoucher = await storage.getVoucherById(id);
  if (!existingVoucher) return { done: true as const, value: res.status(404).json({ message: "Voucher not found" }) };
  const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
  if (blockedVoucherReason) {
    return { done: true as const, value: res.status(403).json({ message: blockedVoucherReason }) };
  }
  if (existingVoucher.companyId !== req.session.currentCompanyId) {
    return {
      done: true as const,
      value: res.status(403).json({ message: "Access denied: Voucher belongs to a different company" }),
    };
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
  try {
    await assertNotIntercompanyTransferLeg(id);
  } catch (legError: unknown) {
    if (sendIntercompanyTransferLegRefusal(res, legError)) return { done: true as const, value: undefined };
    throw legError;
  }

  const userRole = req.session.currentRole;
  if (!userRole) return { done: true as const, value: res.status(403).json({ message: "User role not found" }) };
  if (!hasRolePermission(userRole, "company.privileged")) {
    if (hasRolePermission(userRole, "company.manager")) {
      const existingDate = new Date(existingVoucher.voucherDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      existingDate.setHours(0, 0, 0, 0);
      if (existingDate.getTime() !== today.getTime()) {
        return {
          done: true as const,
          value: res.status(403).json({ message: "Managers can only edit today's vouchers" }),
        };
      }
    } else {
      return {
        done: true as const,
        value: res.status(403).json({ message: "Insufficient permissions to edit vouchers" }),
      };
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
  if (stockTypeRefusal)
    return { done: true as const, value: res.status(stockTypeRefusal.status).json(stockTypeRefusal.body) };
  if (
    nextVoucherType !== existingVoucher.voucherType &&
    voucherTypeRequiresBalance(existingVoucher.voucherType) &&
    !voucherTypeRequiresBalance(nextVoucherType)
  ) {
    return {
      done: true as const,
      value: res.status(400).json({
        message: "A balanced voucher cannot be changed to a voucher type that is exempt from balancing",
      }),
    };
  }
  return { done: false as const, id, voucher, entries, existingVoucher, nextVoucherType };
}
