/** The nightly reconciliation asks for a Factory Daybook mirror only where the voucher writers make one. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { loadDatabaseAccountingConvergenceSnapshots } from "../server/services/accounting/databaseConvergenceAdapter";
import { DAY } from "./helpers/money99bStock";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("Factory Daybook mirrors in the accounting reconciliation", () => {
  it("requires one for a payment only once the company has factory settings", () =>
    withFactoryWorld(
      async (w) => {
        const voucherId = await w.one(
          `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount)
           VALUES ($1, 'Payment', $2, $3, 25) RETURNING id`,
          [w.companyId, `${w.tag}-P`, DAY]
        );
        const expectsDaybook = async () => {
          const snapshots = await db.transaction((tx) =>
            loadDatabaseAccountingConvergenceSnapshots({ tx, companyId: w.companyId })
          );
          return snapshots.find((snapshot) => snapshot.voucherId === voucherId)?.expectsDaybook;
        };

        await w.q(`DELETE FROM factory_settings WHERE company_id = $1`, [w.companyId]);
        expect(await expectsDaybook()).toBe(false);
        await w.q(`INSERT INTO factory_settings (company_id) VALUES ($1)`, [w.companyId]);
        expect(await expectsDaybook()).toBe(true);
      },
      { companyType: "erp" }
    ));
});
