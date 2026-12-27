/**
 * Container sales (server/services/containers/containerSalesService.ts) through
 * POST /api/container-sales and the service itself, against PostgreSQL in one
 * rolled-back transaction per test.
 *
 * Pinned: an unknown or foreign customer, container or commission account and
 * a customer without a ledger account are refused before anything is posted;
 * a sale posts Dr customer / Cr commission for the total, marks the container
 * SOLD and creates the Commission Revenue account when none is named; a second
 * sale of the same container returns the first one without a second voucher.
 */
import { describe, expect, it } from "vitest";

import { containerSalesService } from "../server/services/containers/containerSalesService";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger, nextSeq, otherCompany } from "./helpers/voucherReadFixture";

async function container(w: FactoryWorld, companyId = w.companyId) {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Acme', '') RETURNING id`,
    [companyId, `${w.tag}S${nextSeq()}`]
  );
  return w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id)
     VALUES ($1, $2, '2026-01-01', $3) RETURNING id`,
    [companyId, `${w.tag}C${nextSeq()}`, supplier]
  );
}

async function customer(w: FactoryWorld, companyId = w.companyId, withLedger = true) {
  const ledgerAccountId = withLedger
    ? await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Debtor', 'Asset') RETURNING id`,
        [companyId, `${w.tag}D${nextSeq()}`]
      )
    : null;
  return w.one(
    `INSERT INTO customers (company_id, code, legal_name, ledger_account_id) VALUES ($1, $2, 'Buyer Ltd', $3) RETURNING id`,
    [companyId, `${w.tag}CU${nextSeq()}`, ledgerAccountId]
  );
}

const sale = (containerId: number, customerId: number, extra: Record<string, unknown> = {}) => ({
  containerId,
  customerId,
  saleDate: "2026-06-01",
  containerCost: "900",
  commission: "100",
  totalAmount: "100",
  ...extra,
});

const written = async (w: FactoryWorld) =>
  (
    await w.q<{ sales: number; vouchers: number }>(
      `SELECT (SELECT count(*)::int FROM container_sales WHERE company_id = $1) AS sales,
              (SELECT count(*)::int FROM vouchers WHERE company_id = $1) AS vouchers`,
      [w.companyId]
    )
  )[0];

describe("container sale refusals", () => {
  it("refuses unknown or foreign customers, containers and commission accounts before posting", () =>
    withFactoryWorld(async (w) => {
      const foreign = await otherCompany(w);
      const [own, ownCustomer] = [await container(w), await customer(w)];
      const foreignAccount = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Away', 'Income') RETURNING id`,
        [foreign, `${w.tag}FA`]
      );
      const cases: [Record<string, unknown>, number, string][] = [
        [sale(own, 2147483000), 404, "Customer not found"],
        [sale(own, await customer(w, foreign)), 403, "Customer belongs to a different company"],
        [sale(2147483000, ownCustomer), 404, "Container not found"],
        [sale(await container(w, foreign), ownCustomer), 403, "Container belongs to a different company"],
        [sale(own, await customer(w, w.companyId, false)), 400, "Customer does not have a ledger account"],
        [sale(own, ownCustomer, { commissionAccountId: 2147483000 }), 404, "Commission account not found"],
        [
          sale(own, ownCustomer, { commissionAccountId: foreignAccount }),
          403,
          "Commission account belongs to a different company",
        ],
      ];
      const before = await written(w);
      for (const [body, status, message] of cases) {
        const res = await w.agent.post("/api/container-sales").send(body);
        expect([res.status, res.body.message], message).toEqual([status, message]);
      }
      expect(await written(w)).toEqual(before);
      const [{ status }] = await w.q(`SELECT status FROM containers WHERE id = $1`, [own]);
      expect(status).not.toBe("SOLD");
    }));
});

describe("container sale posting", () => {
  it("posts the sale to a new Commission Revenue account and returns it again for the same container", () =>
    withFactoryWorld(async (w) => {
      const [box, buyer] = [await container(w), await customer(w)];
      const res = await w.agent.post("/api/container-sales").send(sale(box, buyer, { totalAmount: "150.50" }));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const [commission] = await w.q(
        `SELECT id, account_type FROM ledger_accounts WHERE company_id = $1 AND code = 'COMMISSION_REVENUE'`,
        [w.companyId]
      );
      expect(commission.account_type).toBe("Income");
      expect(res.body).toMatchObject({ containerId: box, customerId: buyer, commissionAccountId: commission.id });
      const lines = await w.q(
        `SELECT v.description, ve.debit_amount::text AS debit, ve.credit_amount::text AS credit
           FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id WHERE v.id = $1 ORDER BY ve.id`,
        [res.body.voucherId]
      );
      expect(lines.map((l) => [l.debit, l.credit])).toEqual([
        ["150.50", "0.00"],
        ["0.00", "150.50"],
      ]);
      expect(lines[0].description).toMatch(/^Container sale - .* to Buyer Ltd$/);
      expect((await w.q(`SELECT status FROM containers WHERE id = $1`, [box]))[0].status).toBe("SOLD");

      const before = await written(w);
      const again = await w.agent.post("/api/container-sales").send(sale(box, buyer, { totalAmount: "999" }));
      expect([again.status, again.body.id, again.body.totalAmount]).toEqual([201, res.body.id, "150.50"]);
      expect(await written(w)).toEqual(before);
    }));

  it("uses a named commission account and the sale notes, and posts without a session actor", () =>
    withFactoryWorld(async (w) => {
      const [box, buyer] = [await container(w), await customer(w)];
      const commission = await ledger(w, "Agency fees", "Income");
      const created = await containerSalesService.create(
        w.companyId,
        sale(box, buyer, { commissionAccountId: commission, notes: "Sold at quay" })
      );
      expect(created).toMatchObject({ commissionAccountId: commission, notes: "Sold at quay" });
      const [voucher] = await w.q(`SELECT description FROM vouchers WHERE id = $1`, [created.voucherId]);
      expect(voucher.description).toBe("Sold at quay");
      const credited = await w.q(
        `SELECT ledger_account_id FROM voucher_entries WHERE voucher_id = $1 AND credit_amount > 0`,
        [created.voucherId]
      );
      expect(credited).toEqual([{ ledger_account_id: commission }]);
      expect(await containerSalesService.list(w.companyId)).toHaveLength(1);
      expect(await containerSalesService.listByCustomer(buyer, w.companyId)).toHaveLength(1);
    }));
});
