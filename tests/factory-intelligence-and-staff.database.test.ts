/** Production indicators, supplier scores, alerts, advance repayments, payroll export, attendance devices and employee balances. */
import type { Response as AgentResponse } from "superagent";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { syncEmployeeBalancesFromEntries } from "../server/services/helpers/employeeHelpers";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger } from "./helpers/voucherReadFixture";

const RANGE = { from: "2026-05-01", to: "2026-05-31" };
const worker = (w: FactoryWorld, name: string, extra: Record<string, unknown> = {}) =>
  rowInserter(w.one)("factory_workers", { company_id: w.companyId, full_name: name, ...extra });
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe("production indicators", () => {
  it("total bales, weight and waste by day, worker, mix and supplier", () =>
    withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const ana = await worker(w, "Ana");
      const mix = await w.one(
        `INSERT INTO factory_mix_batches (company_id, batch_code, name, batch_date, created_at) VALUES ($1, 'MB', 'Mix', '2026-05-04', '2026-05-04 08:00') RETURNING id`,
        [w.companyId]
      );
      expect(
        (await w.agent.get("/api/factory/kpis/mixes").query({ from: "2020-01-01", to: "2020-01-02" })).body
      ).toEqual([]);
      const supplier = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Rag House') RETURNING id`,
        [w.companyId]
      );
      const container = await w.one(
        `INSERT INTO factory_containers (company_id, container_number, supplier_id) VALUES ($1, 'CONT-1', $2) RETURNING id`,
        [w.companyId, supplier]
      );
      await w.q(
        `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, cost_per_kg, offloaded_at) VALUES ($1, $2, 1000, 0.5, '2026-05-03')`,
        [w.companyId, container]
      );
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, source_type, container_id, supplier_id, weight_kg) VALUES ($1, 'container', $2, $3, 100)`,
        [mix, container, supplier]
      );
      for (const [ref, day, by] of [
        ["1", "04", ana],
        ["2", "04", ana],
        ["3", "05", null],
      ])
        await w.q(
          `INSERT INTO factory_bales (company_id, reference_number, finalized_at, finalized_by, weight_kg, mix_batch_id, status) VALUES ($1, $2, $3, $4, 30, $5, 'IN_STOCK')`,
          [w.companyId, `${w.tag}-K${ref}`, `2026-05-${day} 12:00`, by, mix]
        );
      await w.q(
        `INSERT INTO factory_waste_entries (company_id, date, kg_waste, supplier_id, mix_batch_id) VALUES ($1, '2026-05-04', 50, $2, NULL), ($1, '2026-05-06', 5, NULL, $3)`,
        [w.companyId, supplier, mix]
      );
      const get = async (path: string) => {
        expect((await w.agent.get(path)).status).toBe(400);
        const res = await w.agent.get(path).query(RANGE);
        expect(res.status, res.text).toBe(200);
        return res.body;
      };
      expect(await get("/api/factory/kpis/daily")).toEqual([
        { date: "2026-05-04", balesProduced: 2, kgPressed: 60, wasteKg: 50 },
        { date: "2026-05-05", balesProduced: 1, kgPressed: 30, wasteKg: 0 },
        { date: "2026-05-06", balesProduced: 0, kgPressed: 0, wasteKg: 5 },
      ]);
      expect(await get("/api/factory/kpis/workers")).toEqual([
        { workerId: ana, workerName: "Ana", balesCount: 2, totalKg: 60 },
      ]);
      const [mixRow] = await get("/api/factory/kpis/mixes");
      expect(mixRow).toMatchObject({ mixBatchId: mix, wastePct: 5, unaccountedKg: 5 });
      // The operator finished entering May production in June.
      await w.q(
        `UPDATE factory_bales SET stock_entry_date=finalized_at::date, finalized_at='2026-06-02' WHERE company_id=$1 AND mix_batch_id=$2`,
        [w.companyId, mix]
      );
      const [score] = await get("/api/factory/suppliers/score");
      expect(score).toMatchObject({ supplierId: supplier, supplierName: "Rag House", outputBales: 3, score: 89 });
    }));

  it("raises each alert once: missing documents, overdue freight, expiring contracts", () =>
    withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      await w.one(`INSERT INTO factory_containers (company_id, container_number) VALUES ($1, 'CONT-9') RETURNING id`, [
        w.companyId,
      ]);
      await w.q(
        `INSERT INTO container_document_types (company_id, code, label, is_required) VALUES ($1::int, 'BL' || $1::int, 'Bill of lading', true)`,
        [w.companyId]
      );
      const line = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Sea Line', '') RETURNING id`,
        [w.companyId, `${w.tag}SL`]
      );
      const shipped = await w.one(
        `INSERT INTO containers (company_id, container_number, import_date, supplier_id)
         VALUES ($1, $2, '2026-01-01', $3) RETURNING id`,
        [w.companyId, `${w.tag}S`, line]
      );
      const freight = (vendor: string | null, due: string | null) =>
        w.one(
          `INSERT INTO container_freight (company_id, container_id, freight_amount, vendor_name, due_date) VALUES ($1, $2, 500, $3, $4) RETURNING id`,
          [w.companyId, shipped, vendor, due]
        );
      const late = await freight("Sea Line", "2026-01-10");
      const settled = await freight(null, "2026-01-10");
      await freight(null, null);
      await freight(null, dayFromNow(20));
      await w.q(
        `INSERT INTO container_freight_payments (company_id, container_freight_id, amount, payment_date) VALUES ($1, $2, 200, '2026-01-05'), ($1, $3, 500, '2026-01-05')`,
        [w.companyId, late, settled]
      );
      await worker(w, "Ana", { contract_end_date: dayFromNow(10) });
      await worker(w, "Ben", { contract_end_date: dayFromNow(90) });
      await worker(w, "Cid");
      const generate = () => w.agent.post("/api/factory/alerts/generate").send({});
      const first = await generate();
      expect(first.body, first.text).toEqual({ newAlerts: 3 });
      expect((await generate()).body).toEqual({ newAlerts: 0 });
      const alerts = (await w.agent.get("/api/factory/alerts")).body;
      const text = JSON.stringify(alerts);
      expect(text).toContain("Freight of 500.00 was due on 2026-01-10. Remaining: 300.00.");
      expect(text).toContain("Contract expiring: Ana");
      expect(text).toContain("Container CONT-9 missing documents");
    }));
});

describe("worker money", () => {
  it("repays every open advance of a month in cash", () =>
    withFactoryWorld(async (w) => {
      const [ana, cash] = [await worker(w, "Ana"), await ledger(w)];
      const advance = (date: string, left: string) =>
        w.one(
          `INSERT INTO factory_worker_advances (company_id, worker_id, amount, remaining_balance, advance_date, repayment_type, fully_paid)
           VALUES ($1, $2, 100, $3, $4, 'Loan', false) RETURNING id`,
          [w.companyId, ana, left, date]
        );
      const [a, b] = [await advance("2026-04-03", "60.00"), await advance("2026-04-20", "15.50")];
      await advance("2026-03-20", "99.00");
      await advance("2026-04-21", "0.00");
      const repay = (body: object) => w.agent.post("/api/factory/advances/repay-by-month").send(body);
      expect((await repay({ month: "April", cashAccountId: cash })).body.message).toBe("month must be YYYY-MM");
      expect((await repay({ month: "2026-04" })).body.message).toBe("cashAccountId is required");
      expect((await repay({ month: "2026-04", cashAccountId: 2_147_481_900 })).body.message).toBe(
        "Cash account not found"
      );
      expect((await repay({ month: "2025-01", cashAccountId: cash })).body.message).toContain(
        "No outstanding advances"
      );
      const done = await repay({
        month: "2026-04",
        cashAccountId: String(cash),
        repaymentDate: "2026-05-02",
        notes: "May cash",
      });
      expect(done.body, done.text).toEqual({ repaid: 2, total: 75.5 });
      expect(
        await w.q(
          `SELECT advance_id, amount, repayment_date::text AS day FROM factory_advance_repayments WHERE company_id = $1 ORDER BY advance_id`,
          [w.companyId]
        )
      ).toEqual([
        { advance_id: a, amount: "60.00", day: "2026-05-02" },
        { advance_id: b, amount: "15.50", day: "2026-05-02" },
      ]);
      const [posted] = await w.q(
        `SELECT sum(e.debit_amount) FILTER (WHERE e.ledger_account_id = $2) AS cash_in, sum(e.credit_amount) AS credits
         FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id WHERE v.company_id = $1`,
        [w.companyId, cash]
      );
      expect(posted).toEqual({ cash_in: "75.50", credits: "75.50" });
      expect((await repay({ month: "2026-04", cashAccountId: cash })).body).toEqual({ repaid: 0, total: 0 });
      const [{ id }] = await w.q(`SELECT id FROM factory_advance_repayments WHERE advance_id = $1`, [a]);
      const drop = (target: unknown) => w.agent.delete(`/api/factory/advance-repayments/${target}`).send({});
      expect((await drop("x")).status).toBe(400);
      expect((await drop(id)).status).toBe(200);
      expect((await drop(id)).status).toBe(404);
      expect(await w.q(`SELECT remaining_balance, fully_paid FROM factory_worker_advances WHERE id = $1`, [a])).toEqual(
        [{ remaining_balance: "60.00", fully_paid: false }]
      );
    }));

  it("prints the payroll of a period over as many pages as it needs", () =>
    withFactoryWorld(async (w) => {
      for (let i = 0; i < 45; i += 1) {
        const id = await worker(w, `Worker ${i}`, i ? { employee_code: `E${i}` } : {});
        await w.q(
          `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, base_salary, bonuses, deductions, net_salary, total_working_days, present_days, absent_days)
           VALUES ($1, $2, '2026-05-01', '2026-05-31', 300, 20, 10, 310, $3, 20.5, $4)`,
          [w.companyId, id, i ? 26 : 0, i % 2 ? 5.5 : 5]
        );
      }
      const res = await w.agent
        .post("/api/factory/payroll/export-pdf")
        .send({ companyId: w.companyId, startDate: "2026-05-01", endDate: "2026-05-31" })
        .buffer(true)
        .parse((response: AgentResponse, done: (error: Error | null, body: Buffer) => void) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
          response.on("end", () => done(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      expect(res.body.toString("latin1").match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
    }));

  it("moves an employee's balance by voucher lines on the employee's own account", () =>
    withFactoryWorld(async (w) => {
      const employee = await w.one(
        `INSERT INTO employees (company_id, code, first_name, last_name, join_date) VALUES ($1, $2, 'Ana', 'Lee', '2026-01-01') RETURNING id`,
        [w.companyId, `${w.tag}AL`]
      );
      const account = (code: string) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, 'Account ' || $2::text, 'Employee') RETURNING id`,
          [w.companyId, code]
        );
      const [own, orphan] = [await account(`EMP-${w.tag}AL`), await account(`EMP-${w.tag}ZZ`)];
      const line = (ledgerAccountId: number, debitAmount: string, creditAmount: string) => ({
        ledgerAccountId,
        debitAmount,
        creditAmount,
      });
      const lines = [line(own, "0", "120.00"), line(own, "20.00", "0"), line(orphan, "5", "0"), line(orphan, "0", "0")];
      const balance = async () =>
        (
          await w.q(`SELECT current_balance, total_deposits, total_withdrawals FROM employees WHERE id = $1`, [
            employee,
          ])
        )[0];
      await syncEmployeeBalancesFromEntries(lines, w.companyId, false, db);
      expect(await balance()).toEqual({
        current_balance: "100.00",
        total_deposits: "120.00",
        total_withdrawals: "20.00",
      });
      await syncEmployeeBalancesFromEntries([{ ...lines[1], employeeId: employee }], w.companyId, true, db);
      expect(await balance()).toEqual({
        current_balance: "120.00",
        total_deposits: "120.00",
        total_withdrawals: "0.00",
      });
      await syncEmployeeBalancesFromEntries([line(own, "0", "0")], w.companyId, false, db);
      expect((await balance()).current_balance).toBe("120.00");
    }));
});

describe("employees", () => {
  const create = (w: FactoryWorld, body: object) =>
    w.agent.post("/api/employees").send({
      companyId: w.companyId,
      firstName: "Ana",
      lastName: "Lee",
      employeeType: "Employee",
      joinDate: "2026-01-01",
      ...body,
    });
  it("get a code from their name, keep a given one, and refuse a taken one", () =>
    withFactoryWorld(async (w) => {
      const [first, second] = [await create(w, {}), await create(w, {})];
      expect(first.status, first.text).toBeLessThan(300);
      expect(first.body.code).toMatch(/^ANALEE/);
      expect(second.body.code).not.toBe(first.body.code);
      expect((await create(w, { code: `${w.tag}-1` })).body.code).toBe(`${w.tag}-1`);
      expect((await create(w, { code: `${w.tag}-1` })).body).toEqual({
        message: "Employee code already exists",
        facts: [{ key: "code", value: `${w.tag}-1` }],
      });
      const listed = (await w.agent.get("/api/employees").query({ companyId: w.companyId })).body;
      expect(listed).toHaveLength(3);
      expect(listed[0]).toMatchObject({ firstName: "Ana", currentBalance: "0.00" });
    }));
});

describe("attendance devices and machine attendance", () => {
  it("are managed by the factory's own administrators only", () =>
    withFactoryWorld(async (w) => {
      const [devices, machine] = [
        "/api/factory/settings/attendance-devices",
        "/api/factory/settings/machine-attendance",
      ];
      const own = { companyId: w.companyId };
      expect((await w.agent.get(devices).query({ companyId: w.companyId + 1 })).status).toBe(403);
      expect((await w.agent.get(devices).query(own)).status).toBe(200);
      const register = (serialNumber: string) =>
        w.agent.post(devices).send({
          ...own,
          action: "register",
          locationId: w.locationId,
          serialNumber,
          name: "Gate",
          model: "K40",
          timezone: "Asia/Beirut",
        });
      const added = await register(`${w.tag}SN`);
      expect(added.status, added.text).toBe(200);
      expect(
        await w.q(`SELECT name, location_id FROM factory_attendance_devices WHERE company_id = $1`, [w.companyId])
      ).toEqual([{ name: "Gate", location_id: w.locationId }]);
      const missing = await w.agent
        .post(devices)
        .send({ ...own, action: "enable", deviceId: 2_147_481_900, enabled: true });
      expect(missing.status).toBe(404);
      expect(
        (await w.agent.post(devices).send({ companyId: w.companyId + 1, action: "rotate", deviceId: 1 })).status
      ).toBe(403);

      const ana = await worker(w, "Ana");
      const schedule = (companyId: number) =>
        w.agent.post(machine).send({
          action: "schedule",
          companyId,
          people: [{ kind: "worker", personId: ana }],
          from: "2026-05-04",
          to: "2026-05-05",
          locationId: w.locationId,
          timezone: "Asia/Beirut",
          shiftName: "Day",
          dayKind: "work",
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          startMinute: 480,
          endMinute: 960,
          graceMinutes: 10,
          breakMinutes: 30,
          halfDayMinutes: 240,
          replaceUnapproved: false,
        });
      expect((await schedule(w.companyId + 1)).status).toBe(403);
      const planned = await schedule(w.companyId);
      expect(planned.status, planned.text).toBe(200);
      const range = { from: "2026-05-04", to: "2026-05-05" };
      expect((await w.agent.get(machine).query({ companyId: w.companyId + 1, ...range })).status).toBe(403);
      const report = await w.agent.get(machine).query({ ...own, ...range });
      expect(report.status, report.text).toBe(200);
      expect(JSON.stringify(report.body)).toContain("Ana");
      const approve = await w.agent.post(machine).send({
        ...own,
        action: "approve",
        reviews: [{ scheduleId: 2_147_481_900, fingerprint: "a".repeat(64) }],
        confirmNoMissingUploads: true,
        approveAbsences: true,
      });
      expect(approve.status).toBeGreaterThanOrEqual(400);
    }));
});

describe("waste dispatch", () => {
  it("writes garbage bales off once and numbers the dispatches", () =>
    withFactoryWorld(async (w) => {
      const category = await w.one(
        `INSERT INTO factory_categories (company_id, name) VALUES ($1, 'Garbage') RETURNING id`,
        [w.companyId]
      );
      const empty = await w.agent.get("/api/factory/waste-dispatch/bales");
      expect(empty.body.bales).toEqual([]);
      const product = await w.one(
        `INSERT INTO factory_bale_products (company_id, code, article_code, name, category_id) VALUES ($1, 'GB', 'GB', 'Garbage bale', $2) RETURNING id`,
        [w.companyId, category]
      );
      const bales: number[] = [];
      for (const place of [w.locationId, null, null])
        bales.push(
          await w.one(
            `INSERT INTO factory_bales (company_id, reference_number, product_id, article_code, weight_kg, status, erp_location_id)
             VALUES ($1, $2, $3, 'GB', 20, 'IN_STOCK', $4) RETURNING id`,
            [w.companyId, `${w.tag}-W${bales.length}`, product, place]
          )
        );
      const list = async (search = "") =>
        (await w.agent.get("/api/factory/waste-dispatch/bales").query({ search })).body.bales.map(
          (b: { id: number }) => b.id
        );
      expect((await list()).sort()).toEqual([...bales].sort());
      expect(await list(`${w.tag}-W1`)).toEqual([bales[1]]);
      const submit = (baleIds: number[], notes?: string) =>
        w.agent.post("/api/factory/waste-dispatch/submit").send({ baleIds, dispatchDate: "2026-05-04", notes });
      const first = await submit([bales[0]], "burnt");
      expect(first.status, first.text).toBe(200);
      const second = await submit([bales[1]]);
      expect(second.status).toBe(200);
      const numbers = (
        await w.q(
          `SELECT dispatch_number, total_bales FROM factory_bale_waste_dispatches WHERE company_id = $1 ORDER BY id`,
          [w.companyId]
        )
      ).map((row) => String(row.dispatch_number));
      expect(numbers.map((n) => Number(n.split("-").pop()))).toEqual([1, 2]);
      const again = await submit([bales[0]]);
      expect(again.status).toBeGreaterThanOrEqual(400);
      expect(again.body.message).toContain("is not available");
      expect(await list()).toEqual([bales[2]]);
      expect(JSON.stringify((await w.agent.get("/api/factory/waste-dispatch/history")).body)).toContain(numbers[1]);
    }));
});
