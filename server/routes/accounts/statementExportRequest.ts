import type { Request } from "express";
import { HttpError } from "../../lib/httpError";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";

function rawQuery(req: Request) {
  const accountTypeRaw = req.query.accountType;
  const accountIdRaw = req.query.accountId;
  const startDateRaw = req.query.startDate;
  const endDateRaw = req.query.endDate;
  if (accountTypeRaw !== undefined && typeof accountTypeRaw !== "string") {
    throw new HttpError(400, "accountType must be a single string value");
  }
  if (typeof accountIdRaw !== "string") {
    throw new HttpError(400, "Invalid accountId");
  }
  if (startDateRaw !== undefined && typeof startDateRaw !== "string") {
    throw new HttpError(400, "startDate must be a single YYYY-MM-DD value");
  }
  if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
    throw new HttpError(400, "endDate must be a single YYYY-MM-DD value");
  }

  return { accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw };
}
export function exportRequest(req: Request) {
  const query = rawQuery(req);
  const { accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw } = query;
  const accountType = accountTypeRaw || "ledger";
  const accountId = Number.parseInt(accountIdRaw, 10);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) {
    throw new HttpError(400, "Invalid accountId");
  }
  const startDate = startDateRaw;
  const endDate = endDateRaw;
  const dateRange = validateStatementDateRange(startDate, endDate);
  if (!dateRange.ok) throw new HttpError(400, dateRange.message);

  return { accountType, accountId, startDate, endDate };
}
