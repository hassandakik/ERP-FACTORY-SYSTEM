/**
 * Two list reads that used to run one query per row, against the real
 * database in one rolled-back transaction each:
 *  - GET /api/payroll/worker-payments-summary sums every worker's credits on
 *    their EMP-{code} account (deleted and optional vouchers excluded) in one grouped query;
 *  - GET /api/pressing-batches reads every batch's bales in one query.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

describe("worker payments summary", () => {
  it("totals each worker's payments with one voucher-entry query", () =>
    withFactoryWorld(async (w) => {
      const worker = (first: string, type = "Worker") =>
        w.one(
          `INSERT INTO employees (company_id, code, first_name, last_name, join_date, employee_type)
           VALUES ($1, $2, $3, 'W', '2026-01-01', $4) RETURNING id`,
          [w.companyId, `${w.tag}${++seq}`, first, type]
        );
      const ids = [await worker("Ali"), await worker("Bea"), await worker("Cy"), await worker("Office", "Employee")];
      const codes = await w.q<{ id: number; code: string }>(`SELECT id, code FROM employees WHERE id = ANY($1)`, [ids]);
      const codeOf = new Map(codes.map((row) => [row.id, row.code]));
      const account = (employeeId: number) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Liability') RETURNING id`,
          [w.companyId, `EMP-${codeOf.get(employeeId)}`]
        );
      const [ali, bea, , office] = ids;
      const aliAccount = await account(ali);
      const beaAccount = await account(bea);
      const officeAccount = await account(office);
      const credit = async (
        accountId: number,
        amount: string,
        opts: { deleted?: boolean; optional?: boolean } = {}
      ) => {
        const voucher = await w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, deleted_at, optional)
           VALUES ($1, $2, 'Payment', '2026-03-01', $3, $4, $5) RETURNING id`,
          [w.companyId, `${w.tag}V${++seq}`, amount, opts.deleted ? new Date() : null, !!opts.optional]
        );
        await w.q(`INSERT INTO voucher_entries (voucher_id, ledger_account_id, credit_amount) VALUES ($1, $2, $3)`, [
          voucher,
          accountId,
          amount,
        ]);
      };
      await credit(aliAccount, "0.10");
      await credit(aliAccount, "0.20");
      await credit(aliAccount, "50", { deleted: true });
      await credit(aliAccount, "60", { optional: true });
      await credit(beaAccount, "12.5");
      await credit(officeAccount, "999");

      let body: { workerPayments: Array<{ workerId: number; totalPaid: string }>; grandTotal: string } = {
        workerPayments: [],
        grandTotal: "",
      };
      const issued = await recordWorldQueries(w.client, async () => {
        body = (await w.agent.get("/api/payroll/worker-payments-summary").expect(200)).body;
      });
      const paid = Object.fromEntries(body.workerPayments.map((row) => [row.workerId, row.totalPaid]));
      expect(paid).toEqual({ [ali]: "0.30", [bea]: "12.50", [ids[2]]: "0.00" });
      expect(body.grandTotal).toBe("12.80");
      expect(issued.filter((sql) => /from "voucher_entries"/i.test(sql))).toHaveLength(1);
    }));
});

describe("pressing batches list", () => {
  it("attaches each batch's own bales and counts with one bale query", () =>
    withFactoryWorld(async (w) => {
      const batch = (createdAt: string) =>
        w.one(`INSERT INTO pressing_batches (company_id, created_at) VALUES ($1, $2) RETURNING id`, [
          w.companyId,
          createdAt,
        ]);
      const older = await batch("2026-03-01");
      const newer = await batch("2026-03-02");
      const empty = await batch("2026-02-01");
      const bale = (batchId: number, status: string) =>
        w.one(
          `INSERT INTO production_bales (company_id, bale_code, barcode_value, status, pressing_batch_id)
           VALUES ($1, $2, $2, $3, $4) RETURNING id`,
          [w.companyId, `${w.tag}B${++seq}`, status, batchId]
        );
      const b1 = await bale(older, "PENDING");
      const b2 = await bale(newer, "IN_STOCK");
      const b3 = await bale(older, "IN_STOCK");
      const b4 = await bale(older, "PENDING");

      let body: Array<{ batch: { id: number }; bales: Array<{ id: number }>; pendingCount: number }> = [];
      const issued = await recordWorldQueries(w.client, async () => {
        body = (await w.agent.get("/api/pressing-batches").expect(200)).body;
      });
      expect(
        body.map((row) => [
          row.batch.id,
          row.bales.map((b) => b.id),
          row.pendingCount,
          (row as unknown as { finalizedCount: number }).finalizedCount,
        ])
      ).toEqual([
        [newer, [b2], 0, 1],
        [older, [b1, b3, b4], 2, 1],
        [empty, [], 0, 0],
      ]);
      expect(issued.filter((sql) => /from "production_bales"/i.test(sql))).toHaveLength(1);
    }));
});
