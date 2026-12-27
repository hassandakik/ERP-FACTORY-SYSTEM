import { db } from "../../db";
import { assertExactReversalAllowedTx, reverseVoucherExactlyTx } from "../accounting/voucherReversal";
import { pcReversalSnapshotTx, capturePcReversalTx } from "./reversalPcCapture";
import { reversalLoader, postingDependencies } from "./voucherExactReversal";

interface ReverseVoucherExactlyInput {
  companyId: number;
  originalVoucherId: number;
  reversalVoucherNumber: string;
  reversalDate: string;
  body: Record<string, unknown>;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function reverseVoucherExactly({
  companyId,
  originalVoucherId,
  reversalVoucherNumber,
  reversalDate,
  body,
  sessionUserId,
  sessionUsername,
}: ReverseVoucherExactlyInput) {
  return db.transaction(async (tx) => {
    await assertExactReversalAllowedTx(tx, companyId, originalVoucherId);
    // A PC in entry mode records the reversal for the cloud (Phase D2).
    const beforeSha256 = await pcReversalSnapshotTx(tx, companyId, originalVoucherId);
    const reversed = await reverseVoucherExactlyTx(
      tx,
      {
        companyId,
        originalVoucherId,
        reversalVoucherNumber,
        reversalDate,
        description: typeof body.description === "string" ? body.description : null,
        actor: {
          userId: sessionUserId,
          username: sessionUsername || "unknown",
        },
      },
      reversalLoader,
      postingDependencies
    );
    if (!reversed.replayed) {
      await capturePcReversalTx(tx, {
        companyId,
        originalVoucherId,
        reversalVoucherId: Number((reversed.voucher as { id: number }).id),
        beforeSha256,
        mode: "exact",
        reversalDate: body.reversalDate,
        reason: null,
        description: body.description,
        actor: { userId: String(sessionUserId), username: sessionUsername || "unknown" },
      });
    }
    return reversed;
  });
}
