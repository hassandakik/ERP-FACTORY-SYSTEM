// Extracted from ./centralPaymentReceiptLifecycleRoute.ts
import { logger } from "../../lib/logger";
import type {
  BuildPaymentReceiptPostingInput,
  PaymentReceiptVoucherType,
} from "../../services/accounting/paymentReceiptPosting";
import { checkAccountWhatsAppRule } from "../factoryWhatsappRoutes";

type PaymentReceiptAccount = Pick<
  BuildPaymentReceiptPostingInput,
  "paymentAccountId" | "paymentAccountType" | "voucherDate"
>;

export async function paymentReceiptWhatsAppPrompt(
  companyId: number,
  voucherId: number,
  body: PaymentReceiptAccount,
  voucherType: PaymentReceiptVoucherType,
  operation: "create" | "update"
): ReturnType<typeof checkAccountWhatsAppRule> {
  const voucherType = body.voucherType;
  // Posting validation accepts only Payment/Receipt; other types never prompt.
  if (voucherType !== "Payment" && voucherType !== "Receipt" && voucherType !== "Journal") return { prompt: false };
  try {
    return await checkAccountWhatsAppRule({
      companyId,
      accountId: Number(body.paymentAccountId),
      accountType: String(body.paymentAccountType),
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
