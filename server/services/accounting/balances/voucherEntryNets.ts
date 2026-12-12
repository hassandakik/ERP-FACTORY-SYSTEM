import { sql, type SQL } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { VOUCHER_BOOKED_ON } from "./ledgerBalanceEngineLiveVouchersOf";

export interface VoucherEntryNetQuery {
  companyId: number;
  /** SQL selecting the voucher ids to read, e.g. a subquery or a literal list. */
  voucherIds: SQL;
  accountIds: readonly number[];
  /** When set, only posted, non-optional, undeleted vouchers booked on or before this date count. */
  liveAsOf?: string;
}

/** Base-currency debit minus credit for each voucher, over the given ledger
 * accounts. Vouchers without entries on those accounts are absent from the map. */
export async function readVoucherEntryNets(
  executor: DatabaseOrTransaction,
  query: VoucherEntryNetQuery
): Promise<Map<number, string>> {
  if (!query.accountIds.length) return new Map();
  const result = await executor.execute(sql`
    SELECT e.voucher_id AS "voucherId",
      SUM(COALESCE(e.base_debit_amount,e.debit_amount)-COALESCE(e.base_credit_amount,e.credit_amount))::text AS net
    FROM voucher_entries e
    JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
    WHERE e.company_id=${query.companyId} AND e.voucher_id IN (${query.voucherIds})
      AND e.ledger_account_id IN (${sql.join(
        query.accountIds.map((id) => sql`${id}`),
        sql`, `
      )})
      ${
        query.liveAsOf
          ? sql`AND v.optional=false AND v.deleted_at IS NULL AND ${VOUCHER_BOOKED_ON}<=${query.liveAsOf}::date`
          : sql``
      }
    GROUP BY e.voucher_id
  `);
  return new Map(
    (result.rows as Array<{ voucherId: number | string; net: string }>).map((row) => [Number(row.voucherId), row.net])
  );
}

/** Total of readVoucherEntryNets across every voucher. */
export async function sumVoucherEntryNets(
  executor: DatabaseOrTransaction,
  query: VoucherEntryNetQuery
): Promise<string> {
  let total = toMoney(0);
  for (const net of (await readVoucherEntryNets(executor, query)).values()) total = total.plus(net);
  return total.toString();
}
