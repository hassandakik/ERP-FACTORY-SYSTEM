import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import {
  readOtherRevenue,
  readReturnVouchers,
  readSaleVouchers,
  type LedgerScope,
  type VoucherEvidence,
} from "../../accounting/integrity/salesLedgerEvidence";
import { compareRounded, notApplicable } from "./reportChecks";

/**
 * A sale in another currency is converted line by line on the document and once
 * for the voucher in the ledger, so each line may leave half a cent. The
 * difference is shown; a voucher counts only when rounding cannot explain it.
 */
export function compareVouchers(key: "sales-ledger" | "returns-ledger", rows: readonly VoucherEvidence[]) {
  const beyondRounding = rows.filter((row) =>
    toMoney(row.document)
      .minus(toMoney(row.ledger))
      .abs()
      .gt(toMoney("0.005").times(row.lines + 1))
  ).length;
  return compareRounded(
    key,
    sumMoney(rows.map((row) => row.document)),
    sumMoney(rows.map((row) => row.ledger)),
    beyondRounding
  );
}

export async function readErpLedgerChecks(tx: DbTransaction, scope: LedgerScope): Promise<StockReportCheck[]> {
  const sales = [...(await readSaleVouchers(tx, scope)), ...(await readOtherRevenue(tx, scope))];
  const returns = await readReturnVouchers(tx, scope);
  return [
    compareVouchers("sales-ledger", sales),
    returns.length ? compareVouchers("returns-ledger", returns) : notApplicable("returns-ledger"),
  ];
}
