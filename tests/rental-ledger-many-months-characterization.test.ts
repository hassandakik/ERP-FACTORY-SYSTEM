/**
 * Creating a contract's monthly rent rows: every due month once, a stored
 * month keeps its amount unless it was stored as zero, and a second run
 * changes nothing. The rows were recorded from the month-by-month insert.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { ensureMonthlyLedgerRows } from "../server/routes/rental/shared/monthly-rows";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("rental monthly rows", () => {
  it("adds the missing months, fills a zero month and keeps the others", () =>
    withFactoryWorld(async (w) => {
      const unitId = await w.one(
        `INSERT INTO property_units (company_id, module, unit_type, unit_number, location_group, active)
         VALUES ($1, 'ERP', 'SHOP', 'S1', 'G', true) RETURNING id`,
        [w.companyId]
      );
      const contractId = await w.one(
        `INSERT INTO property_contracts (company_id, module, unit_id, tenant_name, rental_amount, start_date, status, currency)
         VALUES ($1, 'ERP', $2, 'Tenant', '100.10', '2022-11-17', 'ACTIVE', 'USD') RETURNING id`,
        [w.companyId, unitId]
      );
      for (const [year, month, expected, paid] of [
        [2023, 2, "0", "5.00"],
        [2023, 4, "80.00", "80.00"],
        [2027, 1, "33.00", "33.00"],
      ]) {
        await w.q(
          `INSERT INTO property_monthly_ledger (company_id, module, contract_id, unit_id, year, month, expected_amount, paid_amount)
           VALUES ($1, 'ERP', $2, $3, $4, $5, $6, $7)`,
          [w.companyId, contractId, unitId, year, month, expected, paid]
        );
      }
      const rows = () =>
        w.q(
          `SELECT module, year, month, expected_amount, paid_amount, notes, accrual_voucher_id, unit_id = $2 AS own_unit
             FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY id`,
          [contractId, unitId]
        );
      const history = () =>
        w.q(
          `SELECT op, new_values->>'year' AS year, new_values->>'month' AS month,
                  COALESCE(new_values->>'expected_amount', '-') AS expected
             FROM factory_row_history WHERE table_name = 'property_monthly_ledger' AND company_id = $1 ORDER BY id`,
          [w.companyId]
        );
      const startedAt = performance.now();
      const issued = await recordWorldQueries(w.client, () =>
        db.transaction((tx) => ensureMonthlyLedgerRows(contractId, "2026-06-16", tx))
      );
      process.stderr.write(
        `STATEMENTS rental rows ${issued.length} in ${Math.round(performance.now() - startedAt)} ms\n`
      );
      const stored = await rows();
      expect(stored).toMatchSnapshot("months");
      expect(await history()).toMatchSnapshot("history");
      await db.transaction((tx) => ensureMonthlyLedgerRows(contractId, "2026-06-16", tx));
      expect(await rows()).toEqual(stored);
    }));
});
