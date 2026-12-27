import { db } from "../../db";
import { cancelFxAgentSettlementVoucherTx } from "./fxAgentSettlementCancellation";
import { postPaymentReceiptVoucherTx } from "../accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import type { Decimal } from "decimal.js";

interface RevertFxPaymentToDraftInput {
  cid: number;
  voucherId: number;
  op: Record<string, unknown>;
  eur: Decimal;
  description: string;
  bookUsd: Decimal;
  userId: string;
  sessionUsername: string | undefined;
  clientDate: string;
  sessionUserId: string | undefined;
}

export function revertFxPaymentToDraft({
  cid,
  voucherId,
  op,
  eur,
  description,
  bookUsd,
  userId,
  sessionUsername,
  clientDate,
  sessionUserId,
}: RevertFxPaymentToDraftInput) {
  return db.transaction(async (tx) => {
    const cancelled = await cancelFxAgentSettlementVoucherTx({
      tx,
      companyId: cid,
      voucherId,
      actor: { userId, username: sessionUsername || "unknown" },
      asOfDate: clientDate,
    });
    if (!cancelled) throw new Error("FX payment link changed. Reload and try again");
    const posted = await postPaymentReceiptVoucherTx(tx, {
      companyId: cid,
      voucherType: "Payment",
      voucherDate: String(op.date),
      paymentAccountType: "ledger",
      paymentAccountId: Number(op.walletLedgerId),
      entries: [{ accountType: "factorySupplier", accountId: Number(op.targetId), amount: eur.toFixed(2) }],
      notes: description,
      optional: true,
      currency: "EUR",
      exchangeRate: eur.div(bookUsd).toDecimalPlaces(10).toFixed(10),
      effectiveDate: null,
      sourceId: `${cid}:fx-optional-revert-${voucherId}`,
      actor: { userId: sessionUserId, username: sessionUsername },
      reason: "FX EUR payment made Optional",
    });
    return posted.voucher;
  });
}
