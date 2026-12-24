import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";

import { parseMoneyInput } from "../../../lib/money";
import { z } from "zod";
import { clientRequestId, emptyQuery, idParams, type RequestSchemas } from "../../../lib/validateRequest";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

// description stays optional so the handler keeps its own "required" answer.
export const syncOtherChargesInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    clientRequestId,
    charges: z
      .array(
        z.strictObject({
          description: z.string().optional(),
          amount: z.union([z.string(), z.number()]).optional(),
          currencyCode: z.string().optional(),
          ledgerAccountId: z.number().nullable().optional(),
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export type OtherChargeInput = {
  description: string;
  amount: string;
  currencyCode?: string;
  ledgerAccountId?: number | null;
};

type PreparedCharge = {
  companyId: number;
  containerId: number;
  description: string;
  amount: string;
  currencyCode: string;
  ledgerAccountId: number | null;
  fxRate: string | null;
};

export function prepareVoucherCharges(req: Request, container: { createdAt: Date; arrivalDate: string | null }) {
  const today = getClientDate(req);
  const containerCreatedDate = container.createdAt ? new Date(container.createdAt).toISOString().slice(0, 10) : today;
  const voucherDate = container.arrivalDate || containerCreatedDate;

  // Resolve every external dependency before the destructive portion starts.
  // In particular, unresolved FX must leave all existing rows/vouchers intact.
  const preparedCharges: PreparedCharge[] = [];
  return { voucherDate, preparedCharges };
}

export function resolveChargeAmount(rawCharge: OtherChargeInput, container: { currencyCode: string }) {
  const chargeCcy = rawCharge.currencyCode || container.currencyCode || "USD";
  const chargeAmt = parseMoneyInput(rawCharge.amount || "0");
  return { chargeAmt, chargeCcy };
}

export function resolveCompanyId(req: Request) {
  return resolveActiveCompanyId(req);
}

export function chargeDescription(rawCharge: OtherChargeInput) {
  return rawCharge.description?.trim() ?? "";
}
