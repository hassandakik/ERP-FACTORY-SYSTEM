import { db } from "../../../db";
import { vouchers } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { companyClosedThrough, isDateInClosedPeriod } from "../../accounting/scheduledPostingScope";
import { writeAuditEvent } from "../../audit";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";

interface ReassignOrphanedRecordsInput {
  companyId: number;
  ids: number[];
  newLocation: { id: number; name: string };
  actor: VoucherRetirementActor;
}

export function reassignOrphanedRecords({ companyId, ids, newLocation, actor }: ReassignOrphanedRecordsInput) {
  return db.transaction(async (tx) => {
    const vouchersToUpdate = await tx
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, ids)))
      .orderBy(vouchers.id)
      .for("update");
    if (vouchersToUpdate.length !== ids.length) return { missing: true as const };

    const closedThrough = await companyClosedThrough(companyId, tx);
    const closed = vouchersToUpdate.filter(
      (v) =>
        isDateInClosedPeriod(closedThrough, String(v.voucherDate)) ||
        isDateInClosedPeriod(closedThrough, String(v.effectiveDate ?? v.voucherDate))
    );
    if (closed.length) return { closed: closed.map((v) => v.voucherNumber), closedThrough };

    await tx
      .update(vouchers)
      .set({ locationId: newLocation.id, locationName: newLocation.name })
      .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, ids)));
    for (const voucher of vouchersToUpdate) {
      await writeAuditEvent(
        {
          userId: actor.userId,
          username: actor.username,
          companyId,
          action: "update",
          tableName: "vouchers",
          recordId: voucher.id,
          recordIdentifier: voucher.voucherNumber,
          changes: {
            locationId: { old: voucher.locationId, new: newLocation.id },
            locationName: { old: voucher.locationName, new: newLocation.name },
            reason: { new: "orphaned-records-reassign" },
          },
        },
        tx
      );
    }
    return { updated: vouchersToUpdate.length };
  });
}
