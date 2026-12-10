// Extracted from ./registerDaybookEntryVoidRoute.ts
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import {
  isProductionBonusVoucher,
  sendProductionBonusVoucherLocked,
} from "../../../middleware/productionBonusVoucherBoundary";
import { db } from "../../../db";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { resultRows } from "../../../lib/queryResult";
import { vouchers } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { reverseBonusFromDaybook } from "./daybookEditPolicy";

export async function loadVoidableDaybookVoucher(
  voucherId: number,
  companyId: number,
  res: Response,
  role: "admin" | "owner" | "developer",
  req: Request
) {
  const [voucher] = await db
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId), sql`${vouchers.deletedAt} IS NULL`));
  if (!voucher)
    return { done: true as const, value: res.status(404).json({ message: "Voucher not found or already voided" }) };

  const blockedReason = voucherMutationBlockReason(voucher);
  if (blockedReason) {
    return { done: true as const, value: res.status(409).json({ message: blockedReason }) };
  }

  if (!["Payment", "Receipt", "Journal"].includes(voucher.voucherType)) {
    return {
      done: true as const,
      value: res.status(400).json({ message: `Cannot void ${voucher.voucherType} vouchers from the daybook` }),
    };
  }

  // A synthetic voucher row can also represent a bonus payment. Its
  // generic retirement would strand a POSTED bonus claim. Intercept it here.
  const bonusVoucher = resultRows(
    await db.execute(sql`
        SELECT id, 'daily' AS kind, payment_voucher_id AS "paymentVoucherId",
               reversal_voucher_id AS "reversalVoucherId"
        FROM factory_target_bonus_payments
        WHERE company_id = ${companyId}
          AND (payment_voucher_id = ${voucherId} OR reversal_voucher_id = ${voucherId})
        UNION ALL
        SELECT id, 'weekly' AS kind, payment_voucher_id AS "paymentVoucherId",
               reversal_voucher_id AS "reversalVoucherId"
        FROM factory_target_bonus_weekly_payments
        WHERE company_id = ${companyId}
          AND (payment_voucher_id = ${voucherId} OR reversal_voucher_id = ${voucherId})
        LIMIT 1
      `)
  ) as unknown as Array<{
    id: number;
    kind: "daily" | "weekly";
    paymentVoucherId: number;
    reversalVoucherId: number | null;
  }>;
  if (bonusVoucher.length) {
    if (!hasRolePermissionIgnoringCase(role, "company.admin") && !hasRolePermissionIgnoringCase(role, "company.owner"))
      return {
        done: true as const,
        value: res.status(403).json({ message: "Only Admin or Owner can reverse bonuses" }),
      };
    const claimed = bonusVoucher[0];
    if (Number(claimed.reversalVoucherId) === voucherId)
      return {
        done: true as const,
        value: res
          .status(409)
          .json({ message: "This is an accounting reversal voucher and must remain in audit history" }),
      };
    const result = await reverseBonusFromDaybook(req, Number(companyId), {
      kind: claimed.kind,
      id: Number(claimed.id),
    });
    return { done: true as const, value: res.json({ success: true, retainedAudit: true, ...result }) };
  }
  // Manual production bonuses are reversed from the Production Bonus page,
  // which records the reversal on the bonus too; a generic void here would
  // leave the bonus POSTED against a retired voucher.
  if (await isProductionBonusVoucher(voucherId))
    return { done: true as const, value: sendProductionBonusVoucherLocked(res) };
  return { done: false as const, voucher };
}
