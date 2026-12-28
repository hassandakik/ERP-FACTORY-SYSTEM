// Extracted from ./historical-sales-cost.ts
import type { Request, Response } from "express";
import { z } from "zod";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";
import { privilegedConcurrencyLimit } from "../../../middleware/privilegedEndpointSecurity";

export const repairConcurrency = privilegedConcurrencyLimit({
  scope: "historical-sales-cost-repair",
  maxConcurrent: 1,
});

export function actor(req: Request): string {
  return String(req.session.username || req.session.userId || "developer");
}

const NOT_FOUND_CODES = ["HSCR_RUN_NOT_FOUND", "HSCR_PARTIAL_APPLY_NOT_FOUND"];

/** 404 for a repair run, or a partial apply of it, that does not exist; 500 for anything else. */
export function sendRepairFailure(res: Response, error: unknown) {
  const code = getErrorMessage(error);
  return res.status(NOT_FOUND_CODES.includes(code.split(":")[0]) ? 404 : 500).json({ code });
}

function repairRequestError(code: string): Error {
  const error = new Error();
  error.message = code;
  return error;
}

export function parseCompanyIds(value: unknown): number[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw repairRequestError("HSCR_COMPANY_IDS_NOT_ARRAY");
  const companyIds = [...new Set(value.map((id) => Number(id)))];
  if (companyIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw repairRequestError("HSCR_COMPANY_IDS_INVALID");
  }
  return companyIds;
}

// The handlers keep their own HSCR_* checks: confirmations, hash formats and run ids
// (parsed with parseInt) are compared there, so the schemas only fix the shapes.
const runIdParams = z.strictObject({ runId: stringParam });

const optionalText = z.string().optional();

export const dryRunInput = {
  query: emptyQuery,
  body: z.strictObject({
    confirmation: optionalText,
    companyIds: z
      .array(z.union([z.number(), z.string()]))
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

export const applyInput = {
  params: runIdParams,
  query: emptyQuery,
  body: z.strictObject({ auditHash: optionalText, confirmation: optionalText }),
} satisfies RequestSchemas;

export const partialApplyInput = {
  params: runIdParams,
  query: emptyQuery,
  body: z.strictObject({
    mode: optionalText,
    auditHash: optionalText,
    targetHash: optionalText,
    confirmation: optionalText,
  }),
} satisfies RequestSchemas;

export const rollbackInput = {
  params: runIdParams,
  query: emptyQuery,
  body: z.strictObject({ auditHash: optionalText, confirmation: optionalText }),
} satisfies RequestSchemas;
