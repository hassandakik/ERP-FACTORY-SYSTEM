import type { Request, Response } from "express";
import type { DbLike } from "../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { companyHasRule } from "../../services/company-rules/companyRuleRegistry";
import { isGoldenCoastCompany } from "../../services/sp/goldenCoastCompany";
import { requireSpCompany } from "./spHelpers";

/**
 * The company of a Golden Coast request. When there is none, or it has no
 * Golden Coast setup, the request is answered here and null is returned.
 * `code` is the phase's own "not configured" code.
 */
export async function requireGoldenCoastCompany(
  conn: DbLike,
  req: Request,
  res: Response,
  code: string
): Promise<number | null> {
  const companyId = await requireSpCompany(req, res);
  if (!companyId) return null;
  if (await isGoldenCoastCompany(conn, companyId)) return companyId;
  res.status(409).json({ code, message: "Golden Coast account setup is not configured for this company" });
  return null;
}

/**
 * For the steps that set Golden Coast up, before its accounts exist: the
 * company needs the module switched on in Settings > Companies.
 */
export async function requireGoldenCoastModule(req: Request, res: Response): Promise<number | null> {
  const companyId = await requireSpCompany(req, res);
  if (!companyId) return null;
  if (companyHasRule(companyId, "golden_coast")) return companyId;
  res.status(409).json({
    code: "GC_MODULE_OFF",
    message: "The Golden Coast module is switched off for this company",
  });
  return null;
}
