// Extracted from ./loadNetPositionPartyBalances.ts
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { readErpWorkerAdvanceBalance } from "./readErpWorkerAdvanceBalance";
import { round2, type NetPositionPartyOptions } from "./netPositionPartiesHelpers";

export async function loadWorkers(
  options: NetPositionPartyOptions,
  companyId: number,
  asOf: string | null,
  workersDr: import("decimal.js").Decimal
) {
  return options.canonicalErpPayroll && options.employees === "erp"
    ? await readErpWorkerAdvanceBalance(companyId, asOf)
    : options.employees === "erp" && !asOf
      ? round2(
          Number(
            (
              await db.execute(sql`
          SELECT COALESCE(SUM(remaining_balance::numeric), 0) AS outstanding
          FROM salary_advances
          WHERE company_id = ${companyId} AND fully_paid = false
        `)
            ).rows[0]?.outstanding ?? 0
          )
        )
      : round2(workersDr.toNumber());
}
