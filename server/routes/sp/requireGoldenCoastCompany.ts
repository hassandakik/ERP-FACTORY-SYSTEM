import type { Request, Response } from "express";
import {
  isGoldenCoastCompany,
  type DbLike,
} from "../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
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
