import { RequestRefusal } from "../../lib/requestRefusal";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import type { Request } from "express";
function rawQuery(req: Request) {
  const accountTypeRaw = req.query.accountType;
  const accountIdRaw = req.query.accountId;
  const startDateRaw = req.query.startDate;
  const endDateRaw = req.query.endDate;
  if (accountTypeRaw !== undefined && typeof accountTypeRaw !== "string") {
    throw new RequestRefusal(400, { message: "accountType must be a single string value" });
  }
  if (typeof accountIdRaw !== "string") {
    throw new RequestRefusal(400, { message: "Invalid accountId" });
  }
  if (startDateRaw !== undefined && typeof startDateRaw !== "string") {
    throw new RequestRefusal(400, { message: "startDate must be a single YYYY-MM-DD value" });
  }
  if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
    throw new RequestRefusal(400, { message: "endDate must be a single YYYY-MM-DD value" });
  }

  return { accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw };
}
export function exportRequest(req: Request) {
  const query = rawQuery(req);

  const { accountTypeRaw, accountIdRaw, startDateRaw, endDateRaw } = query;
  const accountType = accountTypeRaw || "ledger";
  const accountId = Number.parseInt(accountIdRaw, 10);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) {
    throw new RequestRefusal(400, { message: "Invalid accountId" });
  }
  const startDate = startDateRaw;
  const endDate = endDateRaw;
  const dateRange = validateStatementDateRange(startDate, endDate);
  if (!dateRange.ok) throw new RequestRefusal(400, { message: dateRange.message });

  return { accountType, accountId, startDate, endDate };
}
