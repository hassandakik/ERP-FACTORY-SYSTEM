/**
 * Audit item 4.4: the deduction lists read the worker's name from
 * worker_masters (docs/engineering/single-masters.md) and return exactly what
 * the old joins to employees and factory_workers returned.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type NameRow = { id: number; workerId: number; workerName: string | null };

/** The query and naming rule of /api/payroll/worker-deductions before the master. */
async function employeeNamesByOldJoin(w: FactoryWorld): Promise<NameRow[]> {
  const rows = await w.q<{ id: number; worker_id: number; first_name: string | null; last_name: string | null }>(
    `SELECT d.id, d.employee_id AS worker_id, e.first_name, e.last_name FROM factory_worker_deductions d
       LEFT JOIN employees e ON e.id = d.employee_id AND e.company_id = $1
      WHERE d.company_id = $1 AND d.employee_id IS NOT NULL ORDER BY d.id`,
    [w.companyId]
  );
  return rows.map((row) => ({
    id: row.id,
    workerId: row.worker_id,
    workerName: `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || `Worker #${row.worker_id}`,
  }));
}

/** The query of /api/factory/worker-deductions before the master. */
const workerNamesByOldJoin = (w: FactoryWorld) =>
  w.q<NameRow>(
    `SELECT d.id, d.worker_id AS "workerId", f.full_name AS "workerName" FROM factory_worker_deductions d
       LEFT JOIN factory_workers f ON f.id = d.worker_id AND f.company_id = $1
      WHERE d.company_id = $1 AND d.worker_id IS NOT NULL ORDER BY d.id`,
    [w.companyId]
  );

async function namesFrom(w: FactoryWorld, url: string): Promise<NameRow[]> {
  const reply = await w.agent.get(url);
  expect(reply.status, reply.text).toBe(200);
  const body = reply.body as (NameRow & Record<string, unknown>)[];
  return body
    .map(({ id, workerId, workerName }) => ({ id, workerId, workerName }))
    .sort((left, right) => left.id - right.id);
}

/**
 * One deduction per person: an employee and a Factory worker with the same id
 * and different names, names with stray spaces, empty names, a Factory worker
 * only, and people of another company.
 */
async function seedDeductions(w: FactoryWorld) {
  const other = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}O`]
  );
  const people: Array<{ employee: [string, string] | null; worker: string; company: number }> = [
    { employee: ["Joe", "Tembo"], worker: "Mary Phiri", company: w.companyId },
    { employee: ["  Ann ", " Lee  "], worker: "  Spaced  Worker ", company: w.companyId },
    { employee: ["", ""], worker: "", company: w.companyId },
    { employee: null, worker: "Factory Only", company: w.companyId },
    { employee: ["Other", "Company"], worker: "Other Company", company: other },
  ];
  const [{ base }] = await w.q<{ base: number }>(
    `SELECT GREATEST((SELECT COALESCE(max(id), 0) FROM employees), (SELECT COALESCE(max(id), 0) FROM factory_workers))::int + 100000 AS base`
  );
  for (const [index, person] of people.entries()) {
    const id = base + index;
    await w.q(`INSERT INTO factory_workers (id, company_id, full_name) VALUES ($1, $2, $3)`, [
      id,
      person.company,
      person.worker,
    ]);
    if (person.employee)
      await w.q(
        `INSERT INTO employees (id, company_id, code, first_name, last_name, join_date)
         VALUES ($1, $2, $3, $4, $5, '2026-01-01')`,
        [id, person.company, `${w.tag}${index}`, ...person.employee]
      );
    const rows = person.employee ? [id, null, null, id] : [id, null];
    for (let at = 0; at < rows.length; at += 2)
      await w.q(
        `INSERT INTO factory_worker_deductions (company_id, worker_id, employee_id, amount, deduction_date)
         VALUES ($1, $2, $3, 5, '2026-03-01')`,
        [w.companyId, rows[at], rows[at + 1]]
      );
  }
  return base;
}

describe("worker names through the master", () => {
  it("/api/payroll/worker-deductions names the same ERP employees as before", () =>
    withFactoryWorld(
      async (w) => {
        const base = await seedDeductions(w);
        const names = await namesFrom(w, "/api/payroll/worker-deductions");
        expect(names).toEqual(await employeeNamesByOldJoin(w));
        expect(names.map((row) => row.workerName)).toEqual([
          "Joe Tembo",
          "Ann   Lee",
          `Worker #${base + 2}`,
          `Worker #${base + 4}`,
        ]);
        await w.q(`UPDATE employees SET last_name = 'Banda', deleted_at = now() WHERE id = $1`, [base]);
        expect((await namesFrom(w, "/api/payroll/worker-deductions"))[0].workerName).toBe("Joe Banda");
      },
      { companyType: "erp" }
    ));

  it("/api/factory/worker-deductions names the same Factory workers as before", () =>
    withFactoryWorld(async (w) => {
      const base = await seedDeductions(w);
      const names = await namesFrom(w, "/api/factory/worker-deductions");
      expect(names).toEqual(await workerNamesByOldJoin(w));
      expect(names.map((row) => row.workerName)).toEqual(["Mary Phiri", "  Spaced  Worker ", "", "Factory Only", null]);
      await w.q(`UPDATE factory_workers SET full_name = 'Renamed', active = false WHERE id = $1`, [base]);
      expect((await namesFrom(w, "/api/factory/worker-deductions"))[0].workerName).toBe("Renamed");
    }));
});
