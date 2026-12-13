import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import {
  attachProductionBonusesToPayroll,
  prepareProductionBonusesForPayroll,
} from "../server/services/payroll/productionBonusPayrollService";
import { cleanupTestData } from "./setup";

const TEST_PREFIX = "bonusattachatomic";
let companyId = 0;
let workerId = 0;
let positionId = 0;

async function deleteBonusFixtures() {
  if (!companyId) return;
  await pool.query("DELETE FROM factory_production_bonus_allocations WHERE company_id = $1", [companyId]);
  await pool.query("DELETE FROM factory_production_bonus_runs WHERE company_id = $1", [companyId]);
  await pool.query("DELETE FROM factory_payrolls WHERE company_id = $1", [companyId]);
}

/** A DRAFT payroll (bonuses 5.00, net 100.00) and one approved, unclaimed 15.10 allocation. */
async function seedDraftPayrollWithApprovedAllocation(productionDate: string) {
  const payroll = await pool.query<{ id: number }>(
    `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, status, bonuses, net_salary)
     VALUES ($1, $2, '2026-10-01', '2026-10-31', 'DRAFT', '5.00', '100.00')
     RETURNING id`,
    [companyId, workerId]
  );
  const run = await pool.query<{ id: number }>(
    `INSERT INTO factory_production_bonus_runs
       (company_id, production_date, position_id, position_name_snapshot, status)
     VALUES ($1, $2::date, $3, 'Press 1', 'APPROVED')
     RETURNING id`,
    [companyId, productionDate, positionId]
  );
  await pool.query(
    `INSERT INTO factory_production_bonus_allocations
       (company_id, run_id, worker_id, worker_name_snapshot, amount, decision_status)
     VALUES ($1, $2, $3, 'Atomic Worker', '15.10', 'APPROVED')`,
    [companyId, run.rows[0].id, workerId]
  );
  return payroll.rows[0].id;
}

async function readPayroll(payrollId: number) {
  const result = await pool.query<{ bonuses: string; net_salary: string; attached: number }>(
    `SELECT p.bonuses::text AS bonuses, p.net_salary::text AS net_salary,
            (SELECT COUNT(*)::int FROM factory_production_bonus_allocations a WHERE a.payroll_id = p.id) AS attached
       FROM factory_payrolls p WHERE p.id = $1`,
    [payrollId]
  );
  return result.rows[0];
}

beforeAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  const company = await pool.query<{ id: number }>(
    `INSERT INTO companies (code, name, company_type, base_currency)
     VALUES ($1, $2, 'factory', 'USD') RETURNING id`,
    [`BAA${Date.now().toString().slice(-5)}`, `${TEST_PREFIX}_TestCompany`]
  );
  companyId = company.rows[0].id;
  const worker = await pool.query<{ id: number }>(
    `INSERT INTO factory_workers (company_id, employee_code, full_name, salary_type, base_salary, active)
     VALUES ($1, $2, 'Atomic Worker', 'Daily', '100.00', true) RETURNING id`,
    [companyId, `${TEST_PREFIX}-W1`]
  );
  workerId = worker.rows[0].id;
  const position = await pool.query<{ id: number }>(
    `INSERT INTO factory_production_positions (company_id, name) VALUES ($1, 'Press 1') RETURNING id`,
    [companyId]
  );
  positionId = position.rows[0].id;
}, 60_000);

beforeEach(async () => {
  await deleteBonusFixtures();
});

afterAll(async () => {
  await deleteBonusFixtures();
  if (companyId) {
    await pool.query("DELETE FROM factory_production_positions WHERE company_id = $1", [companyId]);
    await pool.query("DELETE FROM factory_workers WHERE company_id = $1", [companyId]);
  }
  await cleanupTestData(TEST_PREFIX);
}, 30_000);

describe("production bonus attach is atomic and serialized per payroll", () => {
  it("adds an approved allocation to bonuses and net salary exactly once", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-05");

    await attachProductionBonusesToPayroll(db, payrollId);

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "20.10", net_salary: "115.10", attached: 1 });
  });

  it("applies the bonus once when many attaches for one payroll race", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-06");

    await Promise.all(Array.from({ length: 6 }, () => attachProductionBonusesToPayroll(db, payrollId)));

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "20.10", net_salary: "115.10", attached: 1 });
  });

  it("applies the bonus once when two attaches are both mid-flight before either claims", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-11");

    // Hold the allocation row so both attaches start and stall on the claim,
    // the widest overlap two callers can have. Exactly one bonus must land.
    const blocker = await pool.connect();
    let attaches: Promise<unknown> | undefined;
    try {
      const blockerPid = (await blocker.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      await blocker.query("BEGIN");
      await blocker.query("SELECT id FROM factory_production_bonus_allocations WHERE company_id = $1 FOR UPDATE", [
        companyId,
      ]);
      attaches = Promise.all([
        attachProductionBonusesToPayroll(db, payrollId),
        attachProductionBonusesToPayroll(db, payrollId),
      ]);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const waiting = await pool.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> $1`,
          [blockerPid]
        );
        if (waiting.rows[0].count >= 2) break;
        if (Date.now() > deadline) throw new Error("attaches never reached the lock");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    } finally {
      await blocker.query("COMMIT");
      blocker.release();
    }
    await attaches;

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "20.10", net_salary: "115.10", attached: 1 });
  });

  it("applies the bonus once when prepare and attach race for one payroll", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-07");

    await Promise.all([
      prepareProductionBonusesForPayroll(db, payrollId),
      attachProductionBonusesToPayroll(db, payrollId),
      prepareProductionBonusesForPayroll(db, payrollId),
    ]);

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "20.10", net_salary: "115.10", attached: 1 });
  });

  it("rolls the allocation claim back when a later step fails, so a retry still pays the bonus", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-08");
    // A net salary at the column's numeric(20,2) ceiling makes the payroll
    // UPDATE overflow, after the allocation has already been claimed.
    const ceilingNet = "999999999999999990.00";
    await pool.query("UPDATE factory_payrolls SET net_salary = $2 WHERE id = $1", [payrollId, ceilingNet]);

    await expect(attachProductionBonusesToPayroll(db, payrollId)).rejects.toThrow();
    // Nothing half-applied: the allocation is still unclaimed and pay is unchanged.
    expect(await readPayroll(payrollId)).toEqual({ bonuses: "5.00", net_salary: ceilingNet, attached: 0 });

    await pool.query("UPDATE factory_payrolls SET net_salary = '100.00' WHERE id = $1", [payrollId]);
    await attachProductionBonusesToPayroll(db, payrollId);
    expect(await readPayroll(payrollId)).toEqual({ bonuses: "20.10", net_salary: "115.10", attached: 1 });
  });

  it("joins a caller's transaction, so the caller's rollback also undoes the attach", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-09");

    await expect(
      db.transaction(async (tx) => {
        await attachProductionBonusesToPayroll(tx, payrollId);
        throw new Error("caller aborted");
      })
    ).rejects.toThrow("caller aborted");

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "5.00", net_salary: "100.00", attached: 0 });
  });

  it("leaves a non-draft payroll untouched", async () => {
    const payrollId = await seedDraftPayrollWithApprovedAllocation("2026-10-10");
    await pool.query("UPDATE factory_payrolls SET status = 'APPROVED' WHERE id = $1", [payrollId]);

    await attachProductionBonusesToPayroll(db, payrollId);

    expect(await readPayroll(payrollId)).toEqual({ bonuses: "5.00", net_salary: "100.00", attached: 0 });
  });
});
