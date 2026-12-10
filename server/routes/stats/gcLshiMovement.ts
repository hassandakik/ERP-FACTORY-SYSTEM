import type { Request, Response } from "express";
import { GC_LSHI_MOVEMENT_COMPANY_ID, GC_LSHI_MOVEMENT_START, type GcLshiMovement } from "@shared/gcLshiMovement";
import { readGcLshiLedgerAccounts, readGcLshiMovement } from "../../services/stats/gcLshiMovement";
import { getCompanyBusinessDate } from "../../lib/dateUtils";

export async function sendGcLshiMovement(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const companyId = req.session.currentCompanyId;
  if (companyId !== GC_LSHI_MOVEMENT_COMPANY_ID || req.query.expectedCompany !== String(companyId)) {
    return res.status(403).json({ message: "GC movement is not available for this company" });
  }
  const today = getCompanyBusinessDate("Africa/Lubumbashi");
  const requested = req.query.asOf;
  const parsed =
    typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? new Date(requested + "T00:00:00Z") : null;
  if (
    requested !== undefined &&
    (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== requested)
  ) {
    return res.status(400).json({ message: "Invalid as-of date" });
  }
  const asOf = typeof requested === "string" && requested < today ? requested : today;
  if (asOf < GC_LSHI_MOVEMENT_START) return res.json(null);

  const accounts = await readGcLshiLedgerAccounts(companyId);
  if (accounts.length !== 1) return res.status(503).json({ message: "GC–LSHI ledger could not be uniquely verified" });

  const rows = await readGcLshiMovement(companyId, accounts[0].id, asOf);
  const response: GcLshiMovement = {
    companyId,
    startDate: GC_LSHI_MOVEMENT_START,
    asOf,
    netPayableUsd: rows.length ? rows[0].netPayableUsd : 0,
    count: rows[0]?.count ?? 0,
    vouchers: rows.map(({ count: _count, netPayableUsd: _net, ...row }) => row),
  };
  return res.json(response);
}
