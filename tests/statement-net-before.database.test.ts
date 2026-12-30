/** A bank, fixed asset or employee statement brings forward the live lines booked before its first day. */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const TARGETS = [
  {
    path: "bank",
    insert: `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number)
             VALUES ($1, $2, 'Bank', 'Bank', '1') RETURNING id`,
  },
  {
    path: "fixed-asset",
    insert: `INSERT INTO fixed_assets (company_id, code, name, category, purchase_amount, purchase_date)
             VALUES ($1, $2, 'Van', 'Vehicle', 0, '2026-01-01') RETURNING id`,
  },
  {
    path: "employee",
    insert: `INSERT INTO employees (company_id, code, first_name, last_name, join_date)
             VALUES ($1, $2, 'Net', 'Before', '2026-01-01') RETURNING id`,
  },
] as const;

type Line = { day: string; effective?: string; debit?: string; credit?: string; optional?: boolean; deleted?: boolean };

const LINES: Line[] = [
  { day: "2026-02-10", debit: "100.10" },
  { day: "2026-02-28", credit: "30.05" },
  // Booked by its effective date, on either side of the voucher date.
  { day: "2026-03-05", effective: "2026-02-20", debit: "7" },
  { day: "2026-02-20", effective: "2026-03-05", debit: "1000" },
  // The first day itself, drafts and deleted vouchers are not brought forward.
  { day: "2026-03-01", debit: "2000" },
  { day: "2026-02-10", debit: "4000", optional: true },
  { day: "2026-02-10", debit: "8000", deleted: true },
];

async function post(w: FactoryWorld, path: (typeof TARGETS)[number]["path"], id: number, line: Line, number: string) {
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, effective_date, total_amount, optional, deleted_at)
     VALUES ($1, 'Journal', $2, $3, $4, 1, $5, $6) RETURNING id`,
    [w.companyId, number, line.day, line.effective ?? null, !!line.optional, line.deleted ? "2026-03-09" : null]
  );
  const target = (name: typeof path) => (name === path ? id : null);
  await w.q(
    `INSERT INTO voucher_entries
       (company_id, voucher_id, bank_account_id, fixed_asset_id, employee_id, debit_amount, credit_amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      w.companyId,
      voucherId,
      target("bank"),
      target("fixed-asset"),
      target("employee"),
      line.debit ?? "0",
      line.credit ?? "0",
    ]
  );
}

describe("statement brought forward", () => {
  it.each(TARGETS)("$path", ({ path, insert }) =>
    withFactoryWorld(
      async (w) => {
        const id = await w.one(insert, [w.companyId, `${w.tag}-T`]);
        const other = await w.one(insert, [w.companyId, `${w.tag}-O`]);
        for (const [index, line] of LINES.entries()) await post(w, path, id, line, `${w.tag}-${index}`);
        await post(w, path, other, { day: "2026-02-01", debit: "555" }, `${w.tag}-other`);

        const from = await w.agent.get(`/api/accounts/${path}/${id}/transactions?startDate=2026-03-01`);
        expect(from.status, from.text).toBe(200);
        expect(from.body.preNetBalance).toBe(77.05);
        const all = await w.agent.get(`/api/accounts/${path}/${id}/transactions`);
        expect(all.status, all.text).toBe(200);
        expect(all.body.preNetBalance).toBe(0);
      },
      { companyType: "erp" }
    )
  );
});
