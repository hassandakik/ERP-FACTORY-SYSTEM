import { companyHasRule } from "../../services/company-rules/companyRuleRegistry";
import type { Request, Response } from "express";
import { GC_LSHI_MOVEMENT_START, type GcLshiMovement } from "@shared/gcLshiMovement";
import { readGcLshiLedgerAccounts, readGcLshiMovement } from "../../services/stats/gcLshiMovement";
import { getCompanyBusinessDate } from "../../lib/dateUtils";

/** The active company, when it has the rule and is the one the page expects. */
function gcMovementCompany(req: Request): number | null {
  const companyId = req.session.currentCompanyId;
  if (!companyId || !companyHasRule(companyId, "gc_lshi_position")) return null;
  return req.query.expectedCompany === String(companyId) ? companyId : null;
}

export async function sendGcLshiMovement(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const companyId = gcMovementCompany(req);
  if (companyId === null) {
    return res.status(403).json({ message: "GC movement is not available for this company" });
  }
  const today = getCompanyBusinessDate("Africa/Lubumbashi");
  const requested = req.query.asOf;
  const requestedStart = req.query.fromDate;
  const isDate = (value: unknown): value is string => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (requested !== undefined && !isDate(requested)) return res.status(400).json({ message: "Invalid as-of date" });
  if (requestedStart !== undefined && !isDate(requestedStart))
    return res.status(400).json({ message: "Invalid from date" });
  const asOf = typeof requested === "string" && requested < today ? requested : today;
  const startDate =
    typeof requestedStart === "string" && requestedStart > GC_LSHI_MOVEMENT_START
      ? requestedStart
      : GC_LSHI_MOVEMENT_START;
  if (asOf < GC_LSHI_MOVEMENT_START) return res.json(null);
  if (startDate > asOf) {
    return res.json({ companyId, startDate, asOf, netPayableUsd: 0, count: 0, vouchers: [] } satisfies GcLshiMovement);
  }

  const accounts = await readGcLshiLedgerAccounts(companyId);
  if (accounts.length !== 1) return res.status(503).json({ message: "GC–LSHI ledger could not be uniquely verified" });

  const rows = await readGcLshiMovement(companyId, accounts[0].id, asOf, startDate);
  const response: GcLshiMovement = {
    companyId,
    startDate,
    asOf,
    netPayableUsd: rows.length ? rows[0].netPayableUsd : 0,
    count: rows[0]?.count ?? 0,
    vouchers: rows.map(({ count: _count, netPayableUsd: _net, ...row }) => row),
  };
  return res.json(response);
}
