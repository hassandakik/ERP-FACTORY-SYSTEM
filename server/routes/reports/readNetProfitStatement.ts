import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import type { Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import { readNetProfitStatement as readStatementSnapshot } from "../../services/reports/readNetProfitStatement";

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** JSON projection of the existing workbook calculations, not an independent ledger calculation. */
export async function readNetProfitStatement(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);
    if (req.query.companyId !== undefined && req.query.companyId !== String(companyId))
      return res.status(403).json({ message: "Switch the active company to view its report" });
    const { startDate, endDate } = req.query;
    if (
      (startDate !== undefined && !validDate(startDate)) ||
      (endDate !== undefined && !validDate(endDate)) ||
      (typeof startDate === "string" && typeof endDate === "string" && startDate > endDate)
    )
      return res.status(400).json({ message: "Invalid report date range" });
    // This company-wide statement combines sales, stock valuation and account balances.
    // Resolve both financial grants before any workbook or ledger reads.
    if (!(await requireErpFinancialReportAccess(req, res, "sales", true))) return;
    if (!(await requireErpFinancialReportAccess(req, res, "stock", true))) return;
    res.setHeader("Cache-Control", "private, no-store");
    return res.json(
      await readStatementSnapshot(req, {
        companyId,
        startDate: typeof startDate === "string" ? startDate : null,
        endDate: typeof endDate === "string" ? endDate : null,
      })
    );
  } catch (error: unknown) {
    return sendHttpError(res, error);
  }
}
