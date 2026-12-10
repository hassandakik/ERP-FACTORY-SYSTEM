// Extracted from ./centralPaymentReceiptLifecycleRoute.ts
import { logger } from "../../lib/logger";
import type {
  BuildPaymentReceiptPostingInput,
  PaymentReceiptVoucherType,
} from "../../services/accounting/payment-receipt/paymentReceiptPosting";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";

type PaymentReceiptAccount = Pick<
  BuildPaymentReceiptPostingInput,
  "paymentAccountId" | "paymentAccountType" | "voucherDate" | "entries"
>;

export async function paymentReceiptWhatsAppPrompt(
  companyId: number,
  voucherId: number,
  body: PaymentReceiptAccount,
  voucherType: PaymentReceiptVoucherType,
  operation: "create" | "update"
): ReturnType<typeof checkVoucherWhatsAppPrompt> {
  try {
    return await checkVoucherWhatsAppPrompt({
      companyId,
      preferred: { accountId: body.paymentAccountId, accountType: body.paymentAccountType },
      entries: body.entries,
      voucherType,
      voucherDate: body.voucherDate,
    });
  } catch (error: unknown) {
    const message =
      operation === "update"
        ? "Central Payment/Receipt update WhatsApp check failed (non-fatal)"
        : "Central Payment/Receipt WhatsApp check failed (non-fatal)";
    logger.error(message, { companyId, voucherId, error });
    return { prompt: false };
  }
}
