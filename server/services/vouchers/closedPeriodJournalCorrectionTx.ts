// Extracted from ../../routes/vouchers/updateActiveJournal.ts
import { correctClosedManagementLedgerTx } from "../accounting/closedManagementLedgerCorrection";
import type { Request } from "express";
import { type DbTransaction } from "../../db";
import { findIntercompanyCounterpart } from "../../routes/vouchers/intercompanyCounterpartRescale";
import { expectedVoucherVersion } from "../accounting/voucher/voucherEditVersion";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";

/** A closed-period management journal edit posts a current-period correction before any ordinary edit. */
export async function closedPeriodJournalCorrectionTx(
  tx: DbTransaction,
  p: {
    req: Request;
    companyId: number;
    voucherId: number;
    userId: Request["session"]["userId"];
    counterpart: Awaited<ReturnType<typeof findIntercompanyCounterpart>>;
    role: string;
    proposed: Parameters<typeof correctClosedManagementLedgerTx>[1]["proposed"];
  }
) {
  if (p.counterpart || pcLocalEntryMode()) return null;
  return correctClosedManagementLedgerTx(tx, {
    companyId: p.companyId,
    voucherId: p.voucherId,
    role: p.role,
    actor: { userId: String(p.userId), username: p.req.session.username || "unknown" },
    proposed: p.proposed,
    versionCheck: {
      expectedVersion: expectedVoucherVersion(p.req.body),
      route: "PATCH /api/vouchers/:id/journal",
    },
  });
}
