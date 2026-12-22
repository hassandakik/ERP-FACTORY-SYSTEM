/**
 * DELETE /api/factory/containers/:containerId/freight/:freightId against
 * PostgreSQL, one rolled-back transaction per test. A freight id that belongs
 * to another company must delete nothing, including that company's freight
 * payments; a real delete removes the charge, its payments and writes the
 * daybook entry together.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

async function containerFor(w: FactoryWorld, companyId: number) {
  const code = `${w.tag}F${++seq}`;
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email)
     VALUES ($1, $2::text, $2::text, 'supplier@example.invalid') RETURNING id`,
    [companyId, code]
  );
  return w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id)
     VALUES ($1, $2::text, '2026-01-01', $3) RETURNING id`,
    [companyId, code, supplierId]
  );
}

async function freightWithPayment(w: FactoryWorld, companyId: number, containerId: number) {
  const freightId = await w.one(
    `INSERT INTO container_freight (company_id, container_id, freight_amount, currency)
     VALUES ($1, $2, '150.00', 'USD') RETURNING id`,
    [companyId, containerId]
  );
  await w.q(
    `INSERT INTO container_freight_payments (company_id, container_freight_id, container_id, payment_date, amount)
     VALUES ($1, $2, $3, '2026-01-05', '50.00')`,
    [companyId, freightId, containerId]
  );
  return freightId;
}

const count = async (w: FactoryWorld, sql: string, params: unknown[]) =>
  Number((await w.q<{ n: string }>(sql, params))[0].n);

describe("DELETE /api/factory/containers/:containerId/freight/:freightId", () => {
  it("deletes nothing when the freight id belongs to another company", async () => {
    await withFactoryWorld(async (w) => {
      const ownContainer = await containerFor(w, w.companyId);
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}OTHER`]
      );
      const otherContainer = await containerFor(w, otherCompany);
      const otherFreight = await freightWithPayment(w, otherCompany, otherContainer);

      const response = await w.agent.delete(`/api/factory/containers/${ownContainer}/freight/${otherFreight}`);
      expect(response.status).toBe(404);

      expect(await count(w, `SELECT count(*) AS n FROM container_freight WHERE id = $1`, [otherFreight])).toBe(1);
      expect(
        await count(w, `SELECT count(*) AS n FROM container_freight_payments WHERE container_freight_id = $1`, [
          otherFreight,
        ])
      ).toBe(1);
    });
  });

  it("refuses a container of another company", async () => {
    await withFactoryWorld(async (w) => {
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}OTHER`]
      );
      const otherContainer = await containerFor(w, otherCompany);
      const otherFreight = await freightWithPayment(w, otherCompany, otherContainer);

      const response = await w.agent.delete(`/api/factory/containers/${otherContainer}/freight/${otherFreight}`);
      expect(response.status).toBe(403);
      expect(await count(w, `SELECT count(*) AS n FROM container_freight WHERE id = $1`, [otherFreight])).toBe(1);
    });
  });

  it("deletes the charge with its payments and records it in the daybook", async () => {
    await withFactoryWorld(async (w) => {
      const containerId = await containerFor(w, w.companyId);
      const freightId = await freightWithPayment(w, w.companyId, containerId);

      const response = await w.agent.delete(`/api/factory/containers/${containerId}/freight/${freightId}`);
      expect(response.status, response.text).toBe(200);

      expect(await count(w, `SELECT count(*) AS n FROM container_freight WHERE id = $1`, [freightId])).toBe(0);
      expect(
        await count(w, `SELECT count(*) AS n FROM container_freight_payments WHERE container_freight_id = $1`, [
          freightId,
        ])
      ).toBe(0);
      expect(
        await count(
          w,
          `SELECT count(*) AS n FROM factory_daybook_entries WHERE company_id = $1 AND tx_type = 'FREIGHT_DELETE' AND reference_id = $2`,
          [w.companyId, containerId]
        )
      ).toBe(1);
    });
  });
});
