/** Factory payroll: production bonus decisions, undoing a draft, repairing a payment, and pay from approved machine days. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { loadMachineAttendanceReport } from "../server/services/factory-attendance/machineAttendanceReport";
import { approveMachineAttendance } from "../server/services/factory-attendance/machineAttendanceApproval";
import {
  lockMachineAttendanceCompany,
  saveMachineSchedule,
} from "../server/services/factory-attendance/machineScheduleService";
import {
  assertPreviewedMachineEvidence,
  loadApprovedMachinePayroll,
  lockAndVerifyMachinePayroll,
} from "../server/services/payroll/approvedMachinePayroll";
import { factoryWorkers } from "../shared/schema";
import { eq } from "drizzle-orm";
import { defined } from "../shared/defined";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function payrollWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Presser", active: true });
  const cash = await insert("ledger_accounts", {
    company_id: w.companyId,
    code: `${w.tag}CASH`,
    name: "Cash",
    account_type: "Cash",
    active: true,
  });
  const payroll = (status: string, more: Record<string, unknown> = {}) =>
    insert("factory_payrolls", {
      company_id: w.companyId,
      worker_id: worker,
      period_start: "2026-05-01",
      period_end: "2026-05-31",
      bonuses: "0",
      net_salary: "100.00",
      status,
      ...more,
    });
  const stored = async (id: number) =>
    defined((await w.q(`SELECT status, bonuses, net_salary FROM factory_payrolls WHERE id = $1`, [id]))[0], "payroll");
  return { insert, worker, cash, payroll, stored };
}

describe("payroll with production bonuses", () => {
  async function withAllocation(w: FactoryWorld, decision: string) {
    const p = await payrollWorld(w);
    const payrollId = await p.payroll("DRAFT", { bonuses: decision === "APPROVED" ? "10.00" : "0" });
    const position = await p.insert("factory_production_positions", {
      company_id: w.companyId,
      name: `${w.tag} Press`,
    });
    const run = await p.insert("factory_production_bonus_runs", {
      company_id: w.companyId,
      production_date: "2026-05-04",
      position_id: position,
      position_name_snapshot: "Press",
      target_bales: 10,
      actual_bales: 12,
      extra_bales: 2,
      bonus_per_extra_bale: "5.00",
      bonus_pool: "10.00",
      member_count: 1,
      status: "PENDING",
    });
    await p.insert("factory_production_bonus_allocations", {
      company_id: w.companyId,
      run_id: run,
      worker_id: p.worker,
      worker_name_snapshot: "Presser",
      amount: "10.00",
      decision_status: decision,
      payroll_id: payrollId,
    });
    return { ...p, payrollId };
  }
  const edit = (w: FactoryWorld, id: number, body: Record<string, unknown>) =>
    w.agent.patch(`/api/factory/payroll/${id}`).send(body);

  it("is not approved while a bonus item still waits for a decision", () =>
    withFactoryWorld(async (w) => {
      const p = await withAllocation(w, "PENDING");
      const res = await edit(w, p.payrollId, { status: "APPROVED" });
      expect(res.status, res.text).toBe(409);
      expect(res.body).toMatchObject({ pendingProductionBonus: "10.00" });
      expect((await p.stored(p.payrollId)).status).toBe("DRAFT");
    }));

  it("never takes the total bonus below the approved production bonus", () =>
    withFactoryWorld(async (w) => {
      const p = await withAllocation(w, "APPROVED");
      const low = await edit(w, p.payrollId, { bonuses: "9.99" });
      expect([low.status, low.body.message]).toEqual([
        400,
        "Total bonuses cannot be lower than the approved production bonus ($10.00).",
      ]);
      const raised = await edit(w, p.payrollId, { bonuses: "12.50" });
      expect(raised.status, raised.text).toBe(200);
      expect(await p.stored(p.payrollId)).toEqual({ status: "DRAFT", bonuses: "12.50", net_salary: "102.50" });
    }));
});

describe("undoing and repairing factory payrolls", () => {
  it("gives a deleted draft's advance deductions back to the advance", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const advance = await p.insert("factory_worker_advances", {
        company_id: w.companyId,
        worker_id: p.worker,
        advance_date: "2026-05-02",
        amount: "30.00",
        remaining_balance: "0.00",
        fully_paid: true,
      });
      const id = await p.payroll("DRAFT", { advances: "30.00", net_salary: "70.00" });
      await p.insert("factory_advance_repayments", {
        company_id: w.companyId,
        worker_id: p.worker,
        advance_id: advance,
        amount: "30.00",
        repayment_date: "2026-05-31",
        payroll_id: id,
      });
      const res = await w.agent.delete(`/api/factory/payroll/${id}`);
      expect(res.status, res.text).toBe(200);
      expect(
        await w.q(
          `SELECT remaining_balance AS balance, fully_paid AS paid FROM factory_worker_advances WHERE id = $1`,
          [advance]
        )
      ).toEqual([{ balance: "30.00", paid: false }]);
      expect(await w.q(`SELECT id FROM factory_advance_repayments WHERE advance_id = $1`, [advance])).toEqual([]);
      expect(await w.q(`SELECT id FROM factory_payrolls WHERE id = $1`, [id])).toEqual([]);
    }));

  it("posts the missing payment of a paid payroll once, with one daybook line", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const id = await p.payroll("PAID", { paid_at: "2026-06-02" });
      const fix = () => w.agent.patch(`/api/factory/payrolls/${id}/fix-accounting`).send({ cashAccountId: p.cash });
      const daybook = () =>
        w.q(
          `SELECT tx_date::text AS day, amount_usd AS usd FROM factory_daybook_entries
            WHERE company_id = $1 AND tx_type = 'PAYROLL_PAYMENT' AND reference_id = $2`,
          [w.companyId, id]
        );
      const res = await fix();
      expect(res.status, res.text).toBe(200);
      expect(await daybook()).toEqual([{ day: "2026-06-02", usd: "100.00" }]);
      const paid = await w.q(
        `SELECT e.credit_amount AS credit FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
          WHERE v.company_id = $1 AND e.ledger_account_id = $2 AND v.deleted_at IS NULL`,
        [w.companyId, p.cash]
      );
      expect(paid).toEqual([{ credit: "100.00" }]);
      const again = await fix();
      expect([again.status, again.body.message]).toEqual([400, "Accounting entry already exists for this payroll"]);
      expect(await daybook()).toHaveLength(1);
    }));

  it("marks nothing paid in bulk when a payroll is missing or the cash account is not given", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const id = await p.payroll("APPROVED");
      const pay = (body: Record<string, unknown>) =>
        w.agent.post("/api/factory/payrolls/mark-paid-bulk").send({ paymentDate: "2026-06-02", ...body });
      const missing = await pay({ payrollIds: [id, 2_147_483_000], cashAccountId: p.cash });
      expect(missing.status).toBeGreaterThanOrEqual(400);
      expect(missing.body.message).toContain("not found");
      const noCash = await pay({ payrollIds: [id] });
      expect(noCash.status).toBeGreaterThanOrEqual(400);
      expect(noCash.body.message).toContain("cashAccountId is required");
      expect((await p.stored(id)).status).toBe("APPROVED");
      expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toEqual([]);
    }));
});

describe("pay from approved machine days", () => {
  const day = "2025-12-01";

  async function approvedHoliday(w: FactoryWorld) {
    const p = await payrollWorld(w);
    await w.q(
      `UPDATE factory_workers SET salary_type = 'Daily', base_salary = 30, overtime_rate = 6, contract_start_date = '2025-01-01' WHERE id = $1`,
      [p.worker]
    );
    const actor = { userId: w.userId, username: w.username };
    await saveMachineSchedule(db, w.companyId, "factory", actor, {
      action: "schedule",
      companyId: w.companyId,
      people: [{ kind: "worker", personId: p.worker }],
      from: day,
      to: day,
      locationId: w.locationId,
      timezone: "Asia/Beirut",
      shiftName: "Holiday",
      dayKind: "holiday",
      weekdays: [1],
      startMinute: 480,
      endMinute: 1020,
      graceMinutes: 10,
      breakMinutes: 60,
      halfDayMinutes: 240,
      replaceUnapproved: false,
    });
    const [row] = (await loadMachineAttendanceReport(db, w.companyId, day, day)).rows;
    await approveMachineAttendance(
      db,
      w.companyId,
      actor,
      w.userId,
      {
        action: "approve",
        companyId: w.companyId,
        reviews: [{ scheduleId: row.id, fingerprint: row.fingerprint }],
        confirmNoMissingUploads: true,
        approveAbsences: false,
      },
      [day]
    );
    const workers = await db.select().from(factoryWorkers).where(eq(factoryWorkers.id, p.worker));
    return { ...p, workers };
  }

  it("accepts the previewed evidence, and refuses it after the pay rate changes", () =>
    withFactoryWorld(async (w) => {
      const p = await approvedHoliday(w);
      const period = { from: day, to: day };
      const prepared = await loadApprovedMachinePayroll(db, w.companyId, p.workers, day, day);
      const { fingerprint, hours } = defined(prepared.get(p.worker), "approved evidence");
      expect(hours).toMatchObject({ regularMinutes: 0, dailyUnits: 0 });
      const preview = (evidence: Record<string, string> | undefined, workers = p.workers) =>
        assertPreviewedMachineEvidence(db, w.companyId, workers, period, {
          useApprovedMachineHours: true,
          machineEvidence: evidence,
        });
      const verify = (expected: Record<string, string> | undefined) =>
        db.transaction(async (tx) => {
          await lockMachineAttendanceCompany(tx, w.companyId);
          return lockAndVerifyMachinePayroll(tx, w.companyId, [p.worker], day, day, expected);
        });
      const evidence = { [p.worker]: fingerprint };
      await expect(preview(evidence)).resolves.toBeUndefined();
      expect((await verify(evidence)).reviewed.size).toBe(1);
      await expect(preview(undefined)).rejects.toMatchObject({ statusCode: 409 });
      await expect(verify(undefined)).rejects.toThrow("Preview approved machine payroll before generating");

      await w.q(`UPDATE factory_workers SET base_salary = 31 WHERE id = $1`, [p.worker]);
      const raised = await db.select().from(factoryWorkers).where(eq(factoryWorkers.id, p.worker));
      await expect(preview(evidence, raised)).rejects.toThrow("pay rates changed; preview again");
      await expect(verify(evidence)).rejects.toThrow("pay rates changed; preview again");
    }));

  it("needs at least one worker and a period of one to 31 days", () =>
    withFactoryWorld(async (w) => {
      const p = await approvedHoliday(w);
      const load = (workers: typeof p.workers, from: string, to: string) =>
        loadApprovedMachinePayroll(db, w.companyId, workers, from, to);
      await expect(load([], day, day)).rejects.toThrow("Select workers and valid payroll dates");
      await expect(load(p.workers, "2025-12-01", "2026-01-31")).rejects.toThrow("a period of 1–31 days");
    }));
});
