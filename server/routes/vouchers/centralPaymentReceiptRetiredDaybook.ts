import type { Response } from "express";
import { removeRetiredLocalChargeSql } from "../../services/intercompany/retiredLocalChargeDaybook";
import { pool } from "../../db";
import type { storage } from "../../storage";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";

// ?daybook=1: remove a reversed intercompany payment from the Daybook only.
export async function removeRetiredDaybookPayment(
  res: Response,
  input: {
    voucher: NonNullable<Awaited<ReturnType<typeof storage.getVoucherById>>>;
    companyId: number;
    voucherId: number;
    userId: string | undefined;
  }
): Promise<void> {
  const { voucher, companyId, voucherId, userId } = input;
  if (
    !userId ||
    !voucher.optional ||
    voucher.voucherType !== "Payment" ||
    voucher.sourceModule !== "INTERCOMPANY_CONTAINER" ||
    phase9PaymentFollowUpCaptureActive()
  ) {
    res.status(409).json({ message: "Payment unavailable for Daybook removal. Refresh and review." });
    return;
  }
  const removed = await pool.query(removeRetiredLocalChargeSql, [companyId, voucherId, userId]);
  if (removed.rows.length) {
    res.json({ removedFromDaybook: true });
    return;
  }
  res.status(409).json({
    message: "No removable reversed payment found. Refresh Daybook and check the original offload or transfer.",
  });
}
