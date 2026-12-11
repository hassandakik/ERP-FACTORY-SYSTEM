/**
 * A broker's supplier statement (/api/factory/suppliers/:id/statement)
 * against the real database in one rolled-back transaction: each linked
 * supplier's group still sums its own containers, payments and FX transfers,
 * and adding another linked supplier adds no query.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

interface Group {
  supplierId: number;
  containerCount: number;
  lastActivity: string | null;
  currencyGroups: Array<{
    currencyCode: string;
    totalValue: string;
    totalPaid: string;
    netPayable: string;
    containers: Array<{ containerNumber: string }>;
  }>;
}

async function seed(w: FactoryWorld) {
  const supplier = (name: string, parentId: number | null) =>
    w.one(
      `INSERT INTO factory_suppliers (company_id, name, parent_id, is_active, is_broker)
       VALUES ($1, $2, $3, true, $4) RETURNING id`,
      [w.companyId, name, parentId, parentId === null]
    );
  const container = (supplierId: number, kg: string, rate: string, currency: string, arrival: string) =>
    w.one(
      `INSERT INTO factory_containers (company_id, supplier_id, container_number, status, total_kg, rate_per_kg,
                                       currency_code, arrival_date, freight, freight_currency_code)
       VALUES ($1, $2, $3, 'ARRIVED', $4, $5, $6, $7, 0, $6) RETURNING id`,
      [w.companyId, supplierId, `${w.tag}C${++seq}`, kg, rate, currency, arrival]
    );
  const payment = (supplierId: number, amount: string, currency = "USD") =>
    w.q(
      `INSERT INTO factory_supplier_payments (company_id, supplier_id, amount, amount_usd, currency_code, date)
       VALUES ($1, $2, $3, $3, $4, '2026-03-01')`,
      [w.companyId, supplierId, amount, currency]
    );
  const broker = await supplier("Broker", null);
  const alpha = await supplier("Alpha", broker);
  const beta = await supplier("Beta", broker);
  await container(alpha, "100", "2", "USD", "2026-02-01");
  await container(alpha, "10", "3", "AUD", "2026-02-05");
  await container(beta, "50", "1", "USD", "2026-01-15");
  await payment(alpha, "40");
  await payment(beta, "5");
  // Alpha sends 7 AUD out to Beta, which receives 4 USD back.
  await w.q(
    `INSERT INTO factory_supplier_fx_transfers (company_id, from_supplier_id, to_supplier_id, from_amount,
                                                from_currency_code, fx_rate_to_usd, to_amount_usd, date)
     VALUES ($1, $2, $3, 7, 'AUD', 0.6, 4, '2026-03-02')`,
    [w.companyId, alpha, beta]
  );
  return { broker, alpha, beta, supplier, container };
}

async function statement(w: FactoryWorld, brokerId: number) {
  let groups: Group[] = [];
  const issued = await recordWorldQueries(w.client, async () => {
    const res = await w.agent.get(`/api/factory/suppliers/${brokerId}/statement`).expect(200);
    groups = res.body.linkedSupplierGroups;
  });
  return { groups, issued };
}

describe("broker statement linked supplier groups", () => {
  it("sums each linked supplier's own rows with a constant number of queries", () =>
    withFactoryWorld(async (w) => {
      const { broker, alpha, beta, supplier, container } = await seed(w);
      const first = await statement(w, broker);
      const byId = Object.fromEntries(first.groups.map((g) => [g.supplierId, g]));
      expect(byId[alpha]).toMatchObject({ containerCount: 2, lastActivity: "2026-02-05" });
      expect(byId[alpha].currencyGroups.map((g) => [g.currencyCode, g.totalValue, g.totalPaid, g.netPayable])).toEqual([
        ["USD", "200.00", "40.00", "160.00"],
        ["AUD", "30.00", "7.00", "23.00"],
      ]);
      expect(byId[beta].currencyGroups.map((g) => [g.currencyCode, g.totalValue, g.totalPaid, g.netPayable])).toEqual([
        ["USD", "50.00", "1.00", "49.00"],
      ]);

      const gamma = await supplier("Gamma", broker);
      await container(gamma, "1", "1", "USD", "2026-03-01");
      const second = await statement(w, broker);
      expect(second.groups).toHaveLength(3);
      const supplierReads = (issued: string[]) =>
        issued.filter((sql) => /from "factory_(containers|supplier_payments|supplier_fx_transfers)"/i.test(sql)).length;
      expect(supplierReads(second.issued)).toBe(supplierReads(first.issued));
    }));
});
