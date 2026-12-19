import type { Request, Response } from "express";
import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";

interface ConfirmationInput {
  sensitive: { confirmation: string; requireReason: boolean };
  confirmation: string;
  reason: string;
}

export function sensitiveActionKey(req: Request, res: Response, input: ConfirmationInput) {
  const { sensitive, reason, confirmation } = input;
  if (confirmation !== sensitive.confirmation) {
    res.status(400).json({
      code: "SP_EXACT_CONFIRMATION_REQUIRED",
      message: releaseDebtEnglish(`Type exactly: ${sensitive.confirmation}`),
    });
    return null;
  }
  if (sensitive.requireReason && reason.length < 5) {
    res.status(400).json({
      code: "SP_REASON_REQUIRED",
      message: releaseDebtEnglish("A meaningful reason of at least 5 characters is required."),
    });
    return null;
  }
  const idempotencyKey = String(req.header("Idempotency-Key") ?? req.body?.idempotencyKey ?? "").trim();
  if (!idempotencyKey) {
    res.status(400).json({
      code: "SP_IDEMPOTENCY_KEY_REQUIRED",
      message: releaseDebtEnglish("Idempotency-Key is required for this sensitive action."),
    });
    return null;
  }
  return idempotencyKey;
}
