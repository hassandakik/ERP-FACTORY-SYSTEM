/**
 * One end-date rule for account statements and balances (wave 17 A).
 *
 * The balance engine reads "no asOf" as everything posted, future-dated
 * vouchers included, and every balance card (supplier, customer, ledger,
 * trial balance) does the same. Statements used to stop at the client's
 * today (X-Client-Date), so a statement opened without an end date footed to
 * a different figure than the balance shown beside it whenever a voucher was
 * dated ahead.
 *
 * The rule, consistent with the engine:
 *   - an explicit endDate cuts the statement there, future or not;
 *   - without an endDate the statement lists everything posted, like the
 *     balance, and each line dated after the server's business date (Beirut
 *     today; never the browser's clock) is flagged `futureDated: true`; the
 *     response carries `businessDate` and `futureDatedCount`.
 */
import type { Request } from "express";
import { getClientDate } from "../../lib/dateUtils";
import { type StatementWindow, ISO_DATE, serverBusinessDate } from "../../services/helpers/statementWindow";

export function statementWindow(req: Request): StatementWindow {
  const rawStart =
    typeof req.query.startDate === "string" && ISO_DATE.test(req.query.startDate) ? req.query.startDate : undefined;
  const rawEnd =
    typeof req.query.endDate === "string" && ISO_DATE.test(req.query.endDate) ? req.query.endDate : undefined;
  return { rawStart, effectiveEndDate: rawEnd, asOfDate: getClientDate(req), businessDate: serverBusinessDate() };
}
