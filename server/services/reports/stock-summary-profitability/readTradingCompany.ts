import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { readTradingTurnover } from "../../accounting/integrity/salesLedgerEvidence";
import type { CompanyPeriod } from "./readErpCompany";
import { compareAmounts, notApplicable } from "./reportChecks";
import type { CompanyReportData } from "./reportRow";

/**
 * Hassan Trading buys containers for the other companies and passes them on at
 * cost. It keeps no stock: a container belongs to the company that receives it,
 * where it is counted as inwards. Its sales, purchases and cost of sales are
 * each booked and taken back by an equal journal, so there is no trading
 * profit to report, and counting its sales would count the same goods twice.
 *
 * What was passed on is shown in the check: every amount booked on its trading
 * accounts against what was taken back. Any difference would be a real margin.
 */
export async function readTradingCompany(tx: DbTransaction, period: CompanyPeriod): Promise<CompanyReportData> {
  const traded = await readTradingTurnover(tx, period);
  const check = traded?.accounts
    ? compareAmounts("trading-ledger", toMoney(traded.credit), toMoney(traded.debit), traded.differing)
    : notApplicable("trading-ledger");
  return { source: "trading", opening: [], lines: [], checks: [check], warnings: [] };
}
