/**
 * GET /api/accounts/:type/:id/deleted-vouchers and /statement-pdf
 * (server/routes/accounts/registerAccountDeletedVoucherAndPdfRoutes.ts) for every
 * account kind, one rolled-back transaction per test.
 *
 * Pinned: the deleted list shows only soft-deleted vouchers of this company
 * that touched the account (live vouchers and other accounts stay out), an
 * unknown kind lists nothing; the PDF refuses malformed queries with 400 and
 * a foreign account with 404, and names the file after the account.
 */
import type request from "supertest";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Kind = "ledger" | "bank" | "fixed-asset" | "supplier" | "employee" | "customer";
const COLUMN: Record<Kind, string> = {
  ledger: "ledger_account_id",
  bank: "bank_account_id",
  "fixed-asset": "fixed_asset_id",
  supplier: "supplier_id",
  employee: "employee_id",
  customer: "customer_id",
};

async function accounts(w: FactoryWorld) {
  const t = w.tag;
  const id = (sql: string, code: string) => w.one(sql, [w.companyId, `${t}${code}`]);
  return {
    ledger: await id(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, 'Rent & Co/Ledger', 'Expense', '0', 'Dr') RETURNING id`,
      "L"
    ),
    bank: await id(
      `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number) VALUES ($1, $2, 'Main Bank', 'B', '1') RETURNING id`,
      "B"
    ),
    "fixed-asset": await id(
      `INSERT INTO fixed_assets (company_id, code, name, category, purchase_amount, purchase_date)
       VALUES ($1, $2, 'Press', 'Plant', 10, '2026-01-01') RETURNING id`,
      "A"
    ),
    supplier: await id(
      `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Acme Supply', '') RETURNING id`,
      "S"
    ),
    employee: await id(
      `INSERT INTO employees (company_id, code, first_name, last_name, join_date) VALUES ($1, $2, 'Ann', 'Lee', '2026-01-01') RETURNING id`,
      "E"
    ),
    customer: await id(
      `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer Ltd') RETURNING id`,
      "C"
    ),
  } satisfies Record<Kind, number>;
}

let seq = 0;
async function voucherOn(w: FactoryWorld, kind: Kind, accountId: number, deleted: boolean) {
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, deleted_at)
     VALUES ($1, 'Journal', $2, '2026-02-02', 10, $3) RETURNING id`,
    [w.companyId, `${w.tag}V${++seq}`, deleted ? new Date() : null]
  );
  await w.q(
    `INSERT INTO voucher_entries (company_id, voucher_id, ${COLUMN[kind]}, debit_amount, credit_amount) VALUES ($1, $2, $3, 10, 0)`,
    [w.companyId, voucherId, accountId]
  );
  return voucherId;
}

function binary(test: request.Test): request.Test {
  return test.buffer(true).parse((res, callback) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.on("end", () => callback(null, Buffer.concat(chunks)));
  });
}

describe("deleted vouchers of an account", () => {
  it("lists only this account's soft-deleted vouchers for every account kind", () =>
    withFactoryWorld(async (w) => {
      const ids = await accounts(w);
      for (const kind of Object.keys(COLUMN) as Kind[]) {
        const deleted = await voucherOn(w, kind, ids[kind], true);
        await voucherOn(w, kind, ids[kind], false);
        const res = await w.agent.get(`/api/accounts/${kind}/${ids[kind]}/deleted-vouchers`);
        expect(res.status, kind).toBe(200);
        expect(
          res.body.map((v: { id: number }) => v.id),
          kind
        ).toEqual([deleted]);
      }
      expect((await w.agent.get(`/api/accounts/mystery/${ids.ledger}/deleted-vouchers`)).body).toEqual([]);
      const bad = await w.agent.get(`/api/accounts/ledger/abc/deleted-vouchers`);
      expect([bad.status, bad.body.message]).toEqual([400, "Invalid ID"]);
    }));
});

describe("account statement PDF", () => {
  it("refuses malformed requests before generating anything", () =>
    withFactoryWorld(async (w) => {
      const base = `/api/accounts/ledger/1/statement-pdf`;
      const cases: [string, string][] = [
        [`/api/accounts/ledger/abc/statement-pdf`, "Invalid account ID"],
        [`/api/accounts/mystery/1/statement-pdf`, "Unknown account type"],
        [`${base}?startDate=2026-01-01&startDate=2026-02-01`, "startDate must be a single YYYY-MM-DD value"],
        [`${base}?endDate=2026-01-01&endDate=2026-02-01`, "endDate must be a single YYYY-MM-DD value"],
        [`${base}?lang=en&lang=ar`, "lang must be a single string value"],
      ];
      for (const [url, message] of cases) {
        const res = await w.agent.get(url);
        expect([res.status, res.body.message], url).toEqual([400, message]);
      }
      const reversed = await w.agent.get(`${base}?startDate=2026-03-01&endDate=2026-01-01`);
      expect(reversed.status).toBe(400);
    }));

  it("generates a PDF named after each kind of account and 404s a missing one", () =>
    withFactoryWorld(async (w) => {
      const ids = await accounts(w);
      const expected: Record<Kind, string> = {
        ledger: "Rent___Co_Ledger",
        bank: "Main_Bank",
        "fixed-asset": "Press",
        supplier: "Acme_Supply",
        employee: "Ann_Lee",
        customer: "Buyer_Ltd",
      };
      for (const kind of Object.keys(COLUMN) as Kind[]) {
        await voucherOn(w, kind, ids[kind], false);
        const res = await binary(
          w.agent.get(
            `/api/accounts/${kind}/${ids[kind]}/statement-pdf?startDate=2026-01-01&endDate=2026-12-31&lang=en`
          )
        );
        expect(res.status, kind).toBe(200);
        expect(res.headers["content-type"]).toBe("application/pdf");
        expect(res.headers["content-disposition"], kind).toBe(
          `attachment; filename="statement_${expected[kind]}.pdf"; filename*=UTF-8''statement_${expected[kind]}.pdf`
        );
        expect((res.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
      }
      const missing = await w.agent.get(`/api/accounts/ledger/2147483000/statement-pdf`);
      expect([missing.status, missing.body.message]).toEqual([404, "Account not found"]);
    }));
});
