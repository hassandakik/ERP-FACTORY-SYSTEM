/**
 * Container sales over HTTP (POST /api/container-sales): one balanced voucher
 * debits the customer's ledger and credits Commission Revenue (created on
 * first use), the sale and the container's SOLD status land with it, and a
 * second sale of the same container replays the first instead of posting
 * again. Another company's customer or container is refused without writing.
 * One rolled-back transaction per test.
 */
import { describe, expect, it } from "vitest";

import { type FactoryWorld, withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const URL = "/api/container-sales";

async function setup(w: FactoryWorld, companyId = w.companyId, suffix = "A") {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2::text, $2::text, $3) RETURNING id`,
    [companyId, `${w.tag}S${suffix}`, `${suffix.toLowerCase()}@container-sale.test`]
  );
  const ledger = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Asset')
     RETURNING id`,
    [companyId, `${w.tag}CL${suffix}`]
  );
  const customer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name, ledger_account_id) VALUES ($1, $2::text, $2::text, $3)
     RETURNING id`,
    [companyId, `${w.tag}C${suffix}`, ledger]
  );
  const container = await w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id) VALUES ($1, $2, '2026-03-01', $3)
     RETURNING id`,
    [companyId, `${w.tag}K${suffix}`.slice(0, 20), supplier]
  );
  return { customer, container };
}

const sale = (customerId: number, containerId: number) => ({
  customerId,
  containerId,
  saleDate: "2026-03-05",
  containerCost: "1000.00",
  commission: "150.00",
  totalAmount: "150.00",
});

describe("container sales", () => {
  it("posts one balanced voucher, records the sale, marks the container SOLD and replays", () =>
    withFactoryWorld(async (w) => {
      const { customer, container } = await setup(w);
      const created = await w.agent.post(URL).send(sale(customer, container));
      expect(created.status, created.text).toBe(201);

      const entries = await w.q<{ code: string; debit: string; credit: string }>(
        `SELECT la.code, ve.debit_amount::text AS debit, ve.credit_amount::text AS credit
           FROM voucher_entries ve JOIN ledger_accounts la ON la.id = ve.ledger_account_id
          WHERE ve.voucher_id = $1 ORDER BY ve.debit_amount DESC`,
        [created.body.voucherId]
      );
      expect(entries).toEqual([
        { code: `${w.tag}CLA`, debit: "150.00", credit: "0.00" },
        { code: "COMMISSION_REVENUE", debit: "0.00", credit: "150.00" },
      ]);
      const [commission] = await w.q(
        `SELECT account_type FROM ledger_accounts WHERE company_id = $1 AND code = 'COMMISSION_REVENUE'`,
        [w.companyId]
      );
      expect(commission.account_type).toBe("Income");
      const [row] = await w.q(`SELECT status FROM containers WHERE id = $1`, [container]);
      expect(row.status).toBe("SOLD");

      const again = await w.agent.post(URL).send(sale(customer, container));
      expect(again.status, again.text).toBe(201);
      expect(again.body).toMatchObject({ id: created.body.id, voucherId: created.body.voucherId });
      const sales = await w.q(
        `SELECT count(*)::int AS n FROM container_sales WHERE company_id = $1 AND container_id = $2`,
        [w.companyId, container]
      );
      expect(sales[0].n).toBe(1);
    }));

  it("refuses another company's customer or container without writing", () =>
    withFactoryWorld(async (w) => {
      const own = await setup(w);
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD')
         RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await setup(w, other, "B");
      const wrongCustomer = await w.agent.post(URL).send(sale(foreign.customer, own.container));
      expect(wrongCustomer.status).toBe(403);
      const wrongContainer = await w.agent.post(URL).send(sale(own.customer, foreign.container));
      expect(wrongContainer.status).toBe(403);
      const rows = await w.q(`SELECT count(*)::int AS n FROM container_sales WHERE company_id = $1`, [w.companyId]);
      expect(rows[0].n).toBe(0);
      const [status] = await w.q(`SELECT status FROM containers WHERE id = $1`, [own.container]);
      expect(status.status).toBe("OTW");
    }));
});
