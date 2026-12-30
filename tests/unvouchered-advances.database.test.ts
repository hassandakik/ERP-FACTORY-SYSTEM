/** Which worker advances still need accounting. */
import { expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("lists advances without a payment voucher or a cash account, newest first", () =>
  withFactoryWorld(async (w) => {
    const workerId = await w.one(
      `INSERT INTO factory_workers (company_id, full_name) VALUES ($1, 'Advance worker') RETURNING id`,
      [w.companyId]
    );
    const cashId = await w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Cash', 'Cash') RETURNING id`,
      [w.companyId, `${w.tag}-CASH`]
    );
    const advance = (day: string, cash: number | null) =>
      w.one(
        `INSERT INTO factory_worker_advances (company_id, worker_id, advance_date, amount, remaining_balance, cash_account_id)
         VALUES ($1, $2, $3, 10, 10, $4) RETURNING id`,
        [w.companyId, workerId, day, cash]
      );
    const voucher = (number: string, deleted = false) =>
      w.q(
        `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, deleted_at)
         VALUES ($1, 'Payment', $2, '2026-03-01', 10, $3)`,
        [w.companyId, number, deleted ? "2026-03-02" : null]
      );
    const open = await advance("2026-03-01", cashId);
    const paid = await advance("2026-03-02", cashId);
    const paidThenDeleted = await advance("2026-03-03", cashId);
    const paidWithoutCash = await advance("2026-03-04", null);
    await voucher(`PAYMENT-ADV-${paid}-1`);
    await voucher(`PAYMENT-ADV-${paidThenDeleted}-1`, true);
    await voucher(`PAYMENT-ADV-${paidWithoutCash}-1`);
    // An id that only starts with this advance's id is another advance.
    await voucher(`PAYMENT-ADV-${open}9-1`);

    const res = await w.agent.get("/api/factory/advances/unvouchered");
    expect(res.status, res.text).toBe(200);
    expect(res.body.map((row: { id: number }) => row.id)).toEqual([paidWithoutCash, open]);
    expect(res.body[1]).toMatchObject({ workerId, workerName: "Advance worker", cashAccountId: cashId });
  }));
