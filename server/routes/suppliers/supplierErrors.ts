import { CustomDeleteWindowRefusal } from "../../services/security/customBusinessActionGate";
import type { Response } from "express";

import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { accountHistoryErrorResponse } from "../../services/accounting/account/accountHistoryPolicy";

export class SupplierRouteError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "SupplierRouteError";
  }
}

export function sendSupplierRouteError(res: Response, error: unknown, fallbackStatus: number): Response {
  if (error instanceof CustomDeleteWindowRefusal)
    return res.status(403).json({ code: error.code, message: error.message });
  if (error instanceof SupplierRouteError) {
    return res.status(error.statusCode).json({ message: error.message });
  }

  // An account-history refusal (wave 16 B): opening, company or type change on an account with lines.
  const refused = accountHistoryErrorResponse(error);
  if (refused) return res.status(refused.status).json(refused.body);
  // A closed-period or opening-balance lock refusal from the database (wave 12).
  const closedPeriod = closedPeriodErrorResponse(error);
  if (closedPeriod) return res.status(closedPeriod.status).json(closedPeriod.body);
  // A Properties cutover fence on the supplier row: send its own message, not the failed SQL.
  const fence = propertiesSupplierFenceMessage(error);
  if (fence) return res.status(409).json({ message: fence });
  const message = error instanceof Error ? error.message : String(error);
  return res.status(fallbackStatus).json({ message });
}

const PROPERTIES_SUPPLIER_FENCES = [
  "Centralized original supplier is historical only; use Properties identity",
  "Cannot redirect or disable verified Properties partner identity",
  "Cannot delete enrolled Properties partner supplier",
];

function propertiesSupplierFenceMessage(error: unknown): string | null {
  for (let current: unknown = error, depth = 0; current && depth < 5; depth++) {
    const message = current instanceof Error ? current.message : "";
    const fence = PROPERTIES_SUPPLIER_FENCES.find((text) => message.includes(text));
    if (fence) return fence;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}
