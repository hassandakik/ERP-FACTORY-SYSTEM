import { db } from "../../../../db";
import { factorySuppliers } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logAudit } from "../../../helpers/auditHelpers";
import type { Decimal } from "decimal.js";

interface RestoreSupplierRateFromAuditInput {
  rate: Decimal;
  sid: number;
  companyId: number;
  oldRate: number;
  rateNum: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function restoreSupplierRateFromAudit({
  rate,
  sid,
  companyId,
  oldRate,
  rateNum,
  userId,
  sessionUsername,
}: RestoreSupplierRateFromAuditInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(factorySuppliers)
      .set({ currentRawMaterialCostPerKgUsd: rate.toFixed(), updatedAt: new Date() })
      .where(and(eq(factorySuppliers.id, sid), eq(factorySuppliers.companyId, companyId)));

    await logAudit(
      {
        userId,
        username: sessionUsername || userId,
        companyId,
        action: "update",
        tableName: "factory_suppliers",
        recordId: sid,
        recordIdentifier: `supplier-rate/restore-from-audit — reverted to pre-recompute moving-average rate`,
        changes: { currentRawMaterialCostPerKgUsd: { old: oldRate, new: rateNum } },
      },
      tx
    );
  });
}
