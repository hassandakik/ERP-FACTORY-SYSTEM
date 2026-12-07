import { describe, expect, it } from "vitest";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("Factory roster and payroll projection", () => {
  it("uses each worker's unpaid window and returns the same projected cents as the full preview", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        w.tag + "P",
      ]);
      const worker = (company: number, name: string, active = true) =>
        w.one(
          `INSERT INTO factory_workers (company_id, full_name, active, base_salary, transport_allowance)
         VALUES ($1,$2,$3, 600, 30) RETURNING id`,
          [company, name, active]
        );
      const paid = await worker(w.companyId, "Paid through the 12th");
      const noHistory = await worker(w.companyId, "No history");
      const prepaid = await worker(w.companyId, "Paid ahead");
      const inactive = await worker(w.companyId, "Ended contract", false);
      const foreign = await worker(other, "Other company");
      await w.q(
        `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, status)
        VALUES ($1,$2,'2026-02-01','2026-02-12','PAID'), ($1,$2,'2026-02-13','2026-03-31','DRAFT'),
               ($1,$3,'2026-02-01','2026-03-01','PAID')`,
        [w.companyId, paid, prepaid]
      );
      await w.q(
        `INSERT INTO factory_attendance (company_id,worker_id,attendance_date,status)
        VALUES ($1,$2,'2026-02-11','Present'),($1,$2,'2026-02-15','Half Day'),($1,$2,'2026-02-16','Leave'),
               ($1,$2,'2026-02-17','Absent'),($1,$2,'2026-03-01','Present'),($1,$2,'2026-02-18','Legacy Other')`,
        [w.companyId, paid]
      );
      await w.q(
        `INSERT INTO factory_worker_advances (company_id,worker_id,advance_date,amount,remaining_balance,repayment_type,fully_paid)
        VALUES ($1,$2,'2025-12-01',10,7.65,'salary_deduction',false),($1,$2,'2026-02-01',99,99,'manual_repayment',false),
               ($1,$2,'2026-02-01',40,40,'salary_deduction',true),($1,$2,'2026-02-01',0,'NaN','salary_deduction',false)`,
        [w.companyId, paid]
      );
      await w.q(
        `INSERT INTO factory_worker_deductions (company_id,worker_id,deduction_date,amount,applied)
        VALUES ($1,$2,'2025-12-01',1.34,false),($1,$2,'2025-12-01',99,true),($1,$2,'2025-12-01','NaN',false)`,
        [w.companyId, paid]
      );
      const dueReads = await recordWorldQueries(w.client, async () => {
        const response = await w.agent
          .get("/api/factory/workers/amount-due")
          .set("X-Client-Date", "2026-02-28")
          .expect(200);
        expect(
          Object.keys(response.body)
            .map(Number)
            .sort((a, b) => a - b)
        ).toEqual([paid, noHistory, prepaid]);
        expect(response.body[paid]).toMatchObject({
          periodStart: "2026-02-13",
          periodEnd: "2026-02-28",
          lastPaidThrough: "2026-02-12",
          presentDays: 1.5,
          absenceDays: 1.5,
          advanceDeducted: 7.65,
          pendingDeductions: 1.34,
          base: 32.14,
          transport: 1.61,
          net: 24.76,
        });
        expect(response.body[noHistory]).toMatchObject({
          periodStart: "2026-02-01",
          attendanceRecorded: false,
          net: 630,
        });
        expect(response.body[prepaid]).toMatchObject({ periodStart: "2026-03-02", net: 0, attendanceRecorded: false });
      });
      const payrollReads = dueReads.filter((query) =>
        /\b(factory_attendance|factory_payrolls|factory_worker_advances|factory_worker_deductions)\b/.test(query)
      );
      expect(payrollReads).toHaveLength(1);

      for (const body of [
        { periodStart: "2026-02-01", periodEnd: "2026-02-28" },
        {
          periodStart: "2026-02-13",
          periodEnd: "2026-02-28",
          workerIds: [paid, inactive, foreign],
          bonusPerWorker: "2.75",
          transportOverrides: { [paid]: "0" },
        },
      ]) {
        const full = await w.agent.post("/api/factory/payrolls/preview").send(body).expect(200);
        expect(full.body.some((row: { id: number }) => row.id === foreign)).toBe(false);
        expect(full.body.some((row: { id: number }) => row.id === inactive)).toBe(Boolean(body.workerIds));
        const cents = full.body.reduce((sum: number, row: { net: number }) => sum + Math.round(row.net * 100), 0);
        const compact = await w.agent.post("/api/factory/payrolls/preview?summary=1").send(body).expect(200);
        expect(compact.body).toEqual({ net: cents / 100 });
      }
    }));
});
