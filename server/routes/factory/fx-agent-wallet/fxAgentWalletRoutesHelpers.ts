// Extracted from ./fxAgentWalletRoutes.ts
import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { DATE } from "../../../services/factory/fx-agent-wallet/fxAgentWalletHelpers";

export function company(req: Request) {
  return Number(resolveActiveCompanyId(req) || 0);
}

export function dateOf(req: Request): string {
  const date = String(req.body?.date ?? getClientDate(req));
  if (!DATE.test(date) || date > getClientDate(req)) throw new Error("Date must not be in the future");
  return date;
}
