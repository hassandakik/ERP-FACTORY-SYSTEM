/**
 * The second batch of formerly unbounded lists answers through sendBoundedList:
 * a limit/offset request gets the structured page counted in SQL, a legacy
 * request keeps the plain array. One rolled-back world per endpoint.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function expectPaged(w: FactoryWorld, url: string, total: number) {
  const legacy = await w.agent.get(url).expect(200);
  expect(Array.isArray(legacy.body)).toBe(true);
  expect(legacy.body).toHaveLength(total);
  expect(legacy.headers["x-has-more"]).toBe("false");

  const first = await w.agent.get(url).query({ limit: 2 }).expect(200);
  expect(first.body).toMatchObject({ total, page: 1, limit: 2, hasMore: true });
  expect(first.body.items).toHaveLength(2);
  const last = await w.agent
    .get(url)
    .query({ limit: 2, offset: total - 1 })
    .expect(200);
  expect(last.body).toMatchObject({ total, hasMore: false });
  expect(last.body.items).toHaveLength(1);
  // The pages are the legacy order cut in SQL.
  expect(first.body.items.map((row: { id: number }) => row.id)).toEqual(
    legacy.body.slice(0, 2).map((row: { id: number }) => row.id)
  );
}

async function worker(w: FactoryWorld) {
  return w.one(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, 'Ali') RETURNING id`, [w.companyId]);
}

describe("formerly unbounded lists, batch 2", () => {
  it("GET /api/factory/pos/sales", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO factory_pos_sales (company_id, sale_number, tx_date)
         SELECT $1, $2 || n, '2026-03-01' FROM generate_series(1, 3) n`,
        [w.companyId, w.tag]
      );
      await expectPaged(w, "/api/factory/pos/sales", 3);
    }));

  it("GET /api/factory/worker-deductions and /api/factory/advance-repayments", () =>
    withFactoryWorld(async (w) => {
      const workerId = await worker(w);
      await w.q(
        `INSERT INTO factory_worker_deductions (company_id, worker_id, amount, deduction_date)
         SELECT $1, $2, n, '2026-03-01' FROM generate_series(1, 3) n`,
        [w.companyId, workerId]
      );
      await expectPaged(w, "/api/factory/worker-deductions", 3);

      const advanceId = await w.one(
        `INSERT INTO factory_worker_advances (company_id, worker_id, amount, advance_date)
         VALUES ($1, $2, 100, '2026-02-01') RETURNING id`,
        [w.companyId, workerId]
      );
      await w.q(
        `INSERT INTO factory_advance_repayments (company_id, worker_id, advance_id, amount, repayment_date)
         SELECT $1, $2, $3, n, date '2026-03-01' + n FROM generate_series(1, 3) n`,
        [w.companyId, workerId, advanceId]
      );
      await expectPaged(w, "/api/factory/advance-repayments", 3);
    }));

  it("GET /api/factory/raw-stock/adjustments", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO factory_raw_material_adjustments (company_id, date, kg, type)
         SELECT $1, '2026-03-01', n, 'ADD' FROM generate_series(1, 3) n`,
        [w.companyId]
      );
      await expectPaged(w, "/api/factory/raw-stock/adjustments", 3);
    }));

  it("GET /api/waste-dispatches and /api/files", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO waste_dispatches (company_id, location_id, dispatch_number, dispatch_date)
         SELECT $1, $2, $3 || n, '2026-03-01' FROM generate_series(1, 3) n`,
        [w.companyId, w.locationId, w.tag]
      );
      await expectPaged(w, "/api/waste-dispatches", 3);

      await w.q(
        `INSERT INTO stored_files (company_id, file_name, file_type, file_size, file_data)
         SELECT $1, 'f' || n || '.txt', 'text/plain', 1, 'eA==' FROM generate_series(1, 3) n`,
        [w.companyId]
      );
      await expectPaged(w, "/api/files", 3);
    }));

  it("GET /api/factory/bale-import-batches and the bales of one batch", () =>
    withFactoryWorld(async (w) => {
      const batchId = await w.one(
        `INSERT INTO factory_bale_import_batches (company_id, file_name) VALUES ($1, 'b.xlsx') RETURNING id`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, import_batch_id)
         SELECT $1, $2 || '-' || n, $2 || 'R' || n, 'IN_STOCK', $3 FROM generate_series(1, 3) n`,
        [w.companyId, w.tag, batchId]
      );
      await expectPaged(w, `/api/factory/bale-import-batches/${batchId}/bales`, 3);
      await w.q(
        `INSERT INTO factory_bale_import_batches (company_id, file_name) VALUES ($1, 'c.xlsx'), ($1, 'd.xlsx')`,
        [w.companyId]
      );
      await expectPaged(w, "/api/factory/bale-import-batches", 3);
    }));

  it("GET /api/factory/employees, /api/factory/contacts and /api/factory/fx-rates", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO employees (company_id, code, first_name, last_name, join_date, employee_type)
         SELECT $1, $2 || n, 'E' || n, 'X', '2026-01-01', 'Employee' FROM generate_series(1, 3) n`,
        [w.companyId, w.tag]
      );
      await expectPaged(w, "/api/factory/employees", 3);
      await w.q(`INSERT INTO factory_contacts (company_id, name) SELECT $1, 'C' || n FROM generate_series(1, 3) n`, [
        w.companyId,
      ]);
      await expectPaged(w, "/api/factory/contacts", 3);
      await w.q(
        `INSERT INTO factory_fx_rates (company_id, currency_code, effective_date, rate_to_usd, source)
         SELECT $1, 'EUR', date '2026-01-01' + n, 1.1, 'manual' FROM generate_series(1, 3) n`,
        [w.companyId]
      );
      await expectPaged(w, "/api/factory/fx-rates", 3);
    }));

  it("GET /api/factory/suppliers, /api/factory/waste and /api/factory/bales/unlinked", () =>
    withFactoryWorld(async (w) => {
      await w.q(`INSERT INTO factory_suppliers (company_id, name) SELECT $1, 'S' || n FROM generate_series(1, 3) n`, [
        w.companyId,
      ]);
      await expectPaged(w, "/api/factory/suppliers", 3);
      await w.q(
        `INSERT INTO factory_waste_entries (company_id, date, kg_waste)
         SELECT $1, date '2026-03-01' + n, n FROM generate_series(1, 3) n`,
        [w.companyId]
      );
      // The waste log belongs to the Developer-only Factory dashboard.
      await w.setRole("Developer");
      await expectPaged(w, "/api/factory/waste", 3);
      await w.q(
        `INSERT INTO factory_bales (company_id, reference_number, status, pressed_at)
         SELECT $1, $2 || n, 'IN_STOCK', now() - n * interval '1 hour' FROM generate_series(1, 3) n`,
        [w.companyId, w.tag]
      );
      await expectPaged(w, "/api/factory/bales/unlinked", 3);
    }));
});
