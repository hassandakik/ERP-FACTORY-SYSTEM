/**
 * Real database transaction test, using only the rolled-back test fixture.
 * No production connection or real fiscal close is involved.
 */
import { describe, expect, it } from "vitest";
import { defined } from "@shared/defined";
import { db } from "../server/db";
import { postClosedPosPriceCorrectionTx } from "../server/services/pos/edit/postClosedPosPriceCorrection";
import { assertVoucherEditableTx } from "../server/services/accounting/voucherCorrection";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("closed ERP POS price correction", () => {
  it("keeps closed stock, sale and entries unchanged; records only current-period deltas", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "CASH", "Cash");
      const revenue = await ledger(w, "SALES", "Income");
      const item = await w.one(
        "INSERT INTO stock_items (company_id,code,name,uom) VALUES ($1,$2,'Correction SKU','PCS') RETURNING id",
        [w.companyId, w.tag + "SKU"]
      );
      const voucherId = await w.one(
        "INSERT INTO vouchers (company_id,voucher_number,voucher_type,voucher_date,total_amount,location_id,currency,optional) VALUES ($1,$2,'Sales','2026-01-15',1000,$3,'USD',false) RETURNING id",
        [w.companyId, w.tag + "SALE", w.locationId]
      );
      await w.q(
        "INSERT INTO voucher_entries (company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES ($1,$2,$3,1000,0),($1,$2,$4,0,1000)",
        [w.companyId, voucherId, cash, revenue]
      );
      const line = await w.one(
        "INSERT INTO sales_items (voucher_id,stock_item_id,quantity,selling_price,cost_price,total_sales,total_cost,profit,value_moved) VALUES ($1,$2,10,100,70,1000,700,300,700) RETURNING id",
        [voucherId, item]
      );
      await w.q(
        "INSERT INTO inventory (company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES ($1,$2,$3,20,70,1400)",
        [w.companyId, w.locationId, item]
      );
      await closeBooks(w, "2026-01-31");
      const original = async () => ({
        voucher: await w.q("SELECT * FROM vouchers WHERE id=$1", [voucherId]),
        entries: await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [voucherId]),
        items: await w.q("SELECT * FROM sales_items WHERE voucher_id=$1 ORDER BY id", [voucherId]),
        stock: await w.q("SELECT * FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3", [
          w.companyId,
          w.locationId,
          item,
        ]),
      });
      const before = await original();
      const apply = (price: string, revision: number, quantity = "10") =>
        db.transaction((tx) =>
          postClosedPosPriceCorrectionTx(tx, {
            voucherId,
            currentCompanyId: w.companyId,
            userId: w.userId,
            username: w.username,
            userRole: "Admin",
            canSellNegativeStock: false,
            body: {
              closedPeriodCorrectionRevision: revision,
              description: "",
              items: [{ id: line, stockItemId: item, quantity, sellingPrice: price }],
              paymentAccountType: "cash",
              paymentAccountId: cash,
              isCreditSale: false,
              voucherDate: "2026-01-15",
              locationId: w.locationId,
            },
          })
        );
      const first = await apply("115", 0);
      expect(first.body.correctionAmount).toBe("150.00");
      const correctionId = defined(first.body.voucher, "first.body.voucher").id;
      expect(first.body.correctionDate).not.toBe("2026-01-15");
      expect(await original()).toEqual(before);
      expect((await apply("115", 0)).body.correctionAmount).toBe("0.00");
      await expect(apply("120", 0)).rejects.toMatchObject({ code: "STALE_DOCUMENT" });
      const second = await apply("110", correctionId);
      expect(second.body.correctionAmount).toBe("-50.00");
      const deltas = await w.q(
        `SELECT count(*)::int AS count, sum(s.total_sales)::numeric AS revenue,
        sum(s.quantity)::numeric AS qty,sum(s.total_cost)::numeric AS cost
        FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id
        WHERE v.company_id=$1 AND v.source_module='ERP_POS_CORRECTION'`,
        [w.companyId]
      );
      expect(deltas[0].count).toBe(2);
      expect(Number(deltas[0].revenue)).toBe(100);
      expect(Number(deltas[0].qty)).toBe(0);
      expect(Number(deltas[0].cost)).toBe(0);
      expect(await original()).toEqual(before);
      await expect(
        db.transaction((tx) => assertVoucherEditableTx(tx, correctionId, { companyId: w.companyId }))
      ).rejects.toMatchObject({ code: "CLOSED_POS_CORRECTION_IMMUTABLE" });
      const increased = await apply("110", defined(second.body.voucher, "second.body.voucher").id, "12");
      expect(increased.body.correctionAmount).toBe("220.00");
      expect(increased.body.costProfitDelta).toBe("80.00");
      const afterIncrease = await original();
      expect(afterIncrease.items).toEqual(before.items);
      expect(afterIncrease.entries).toEqual(before.entries);
      expect(Number(afterIncrease.stock[0].quantity)).toBe(18);
      expect(Number(afterIncrease.stock[0].total_value)).toBe(1260);
      const decreased = await apply("110", defined(increased.body.voucher, "increased.body.voucher").id, "9");
      expect(decreased.body.correctionAmount).toBe("-330.00");
      expect(decreased.body.costProfitDelta).toBe("-120.00");
      expect(Number((await original()).stock[0].quantity)).toBe(21);
      const alternate = await w.one(
        "INSERT INTO stock_items (company_id,code,name,uom) VALUES ($1,$2,'Replacement SKU','PCS') RETURNING id",
        [w.companyId, w.tag + "ALT"]
      );
      await w.q(
        "INSERT INTO inventory (company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES ($1,$2,$3,20,50,1000)",
        [w.companyId, w.locationId, alternate]
      );
      const cash2 = await ledger(w, "CASH2", "Cash");
      const replacement = await db.transaction((tx) =>
        postClosedPosPriceCorrectionTx(tx, {
          voucherId,
          currentCompanyId: w.companyId,
          userId: w.userId,
          username: w.username,
          userRole: "Admin",
          canSellNegativeStock: false,
          body: {
            closedPeriodCorrectionRevision: defined(decreased.body.voucher, "decreased.body.voucher").id,
            description: "",
            items: [{ stockItemId: alternate, quantity: "9", sellingPrice: "110" }],
            paymentAccountType: "cash",
            paymentAccountId: cash2,
            isCreditSale: false,
            voucherDate: "2026-01-15",
            locationId: w.locationId,
          },
        })
      );
      expect(replacement.body.correctionAmount).toBe("0.00");
      expect(replacement.body.costProfitDelta).toBe("180.00");
      expect(Number((await original()).stock[0].quantity)).toBe(30);
      expect(
        Number(
          (
            await w.q("SELECT quantity FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3", [
              w.companyId,
              w.locationId,
              alternate,
            ])
          )[0].quantity
        )
      ).toBe(11);
      const cancel = () =>
        db.transaction((tx) =>
          postClosedPosPriceCorrectionTx(
            tx,
            {
              voucherId,
              currentCompanyId: w.companyId,
              userId: w.userId,
              username: w.username,
              userRole: "Admin",
              canSellNegativeStock: false,
              body: {
                description: "",
                items: [],
                paymentAccountType: undefined,
                paymentAccountId: undefined,
                isCreditSale: undefined,
                voucherDate: undefined,
                locationId: undefined,
              },
            },
            { cancel: true }
          )
        );
      expect((await cancel()).body.correctionAmount).toBe("-990.00");
      expect((await cancel()).body.correctionAmount).toBe("0.00");
      expect(
        Number(
          (
            await w.q("SELECT quantity FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3", [
              w.companyId,
              w.locationId,
              alternate,
            ])
          )[0].quantity
        )
      ).toBe(20);
      expect((await original()).items).toEqual(before.items);
      expect((await original()).entries).toEqual(before.entries);
      const net = await w.q(
        "SELECT sum(s.total_sales) AS revenue,sum(s.total_cost) AS cost,sum(s.quantity) AS quantity FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id WHERE v.company_id=$1 AND (v.id=$2 OR v.source_module='ERP_POS_CORRECTION')",
        [w.companyId, voucherId]
      );
      expect(Number(net[0].revenue)).toBe(0);
      expect(Number(net[0].cost)).toBe(0);
      expect(Number(net[0].quantity)).toBe(0);
    });
  }, 60000);
});

import { changeManagementPeriod } from "../server/services/accounting/managementPeriodLock";
import {
  readCanonicalErpNetPosition,
  readCanonicalErpPositionPeriod,
} from "../server/helpers/readCanonicalErpNetPosition";
import { computeNetPositionFigures } from "../server/routes/stats/computeNetPositionFigures";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { correctClosedManagementLedgerTx } from "../server/services/accounting/closedManagementLedgerCorrection";
import { readVoucherEditVersion } from "../server/services/accounting/voucher/voucherEditVersion";
import { sql } from "drizzle-orm";
import type { Request, Response } from "express";
describe("ERP management period (no fiscal closing journal)", () => {
  it("freezes a dated snapshot, protects history and shares the same baseline with Excel", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "MGCASH", "Cash");
      const exp = await ledger(w, "MGEXP", "Expense");
      const posted = await db.transaction((tx) =>
        postErpVoucherTx(tx, {
          companyId: w.companyId,
          voucherType: "Journal",
          voucherDate: "2026-01-15",
          currency: "USD",
          description: "Original expense",
          lines: [
            { ledgerAccountId: exp, debit: "100" },
            { ledgerAccountId: cash, credit: "100" },
          ],
          source: { type: "manual-journal", id: "mg-" + w.tag },
          actor: { userId: w.userId, username: w.username },
        })
      );
      const actor = { userId: w.userId, username: w.username, role: "Admin" };
      const preview = await changeManagementPeriod(w.companyId, actor, { action: "preview", date: "2026-01-31" });
      if (!("snapshotHash" in preview)) throw new Error("Missing management preview");
      const count = () =>
        w.q<{ n: number }>("SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1", [w.companyId]);
      const before = await count();
      await changeManagementPeriod(w.companyId, actor, {
        action: "lock",
        date: "2026-01-31",
        expectedRevision: 0,
        expectedSnapshotHash: preview.snapshotHash,
        reason: "Test approved opening",
      });
      expect(await count()).toEqual(before);
      expect(
        await w.q("SELECT count(*)::int AS n FROM fiscal_period_closures WHERE company_id=$1", [w.companyId])
      ).toEqual([{ n: 0 }]);
      await expect(
        db.transaction((tx) => tx.execute(sql`UPDATE vouchers SET total_amount=50 WHERE id=${posted.voucher.id}`))
      ).rejects.toThrow();
      const version = await readVoucherEditVersion(db, posted.voucher.id, w.companyId);
      const original = await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [posted.voucher.id]);
      const correction = () =>
        db.transaction((tx) =>
          correctClosedManagementLedgerTx(tx, {
            companyId: w.companyId,
            voucherId: posted.voucher.id,
            role: "Admin",
            actor,
            versionCheck: { expectedVersion: version ?? undefined, route: "test" },
            proposed: {
              voucher: {
                companyId: w.companyId,
                voucherType: "Journal",
                voucherDate: "2026-01-15",
                currency: "USD",
                totalAmount: "125",
                description: "Corrected expense",
              },
              entries: [
                { ledgerAccountId: exp, debitAmount: "125", creditAmount: "0" },
                { ledgerAccountId: cash, debitAmount: "0", creditAmount: "125" },
              ],
            },
          })
        );
      const corrected = await correction();
      expect(corrected?.closedPeriodCorrection).toBe(true);
      expect(await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [posted.voucher.id])).toEqual(
        original
      );
      expect(await count()).toEqual([{ n: before[0].n + 2 }]);
      await expect(correction()).rejects.toThrow();
      expect(await count()).toEqual([{ n: before[0].n + 2 }]);
      const opening = await readCanonicalErpNetPosition(w.companyId, "2026-01-31", false, true);
      expect(opening.netPosition).toBe(preview.snapshot.netPosition);
      const end = defined(corrected, "corrected").correctionDate;
      const period = await readCanonicalErpPositionPeriod(w.companyId, "2026-02-01", end);
      const actual = await readCanonicalErpNetPosition(w.companyId, end);
      expect(period.netPosition).toBeCloseTo(actual.netPosition - opening.netPosition, 2);
      const query: Request["query"] = { fromDate: "2026-02-01", toDate: end };
      const figures = await computeNetPositionFigures(
        { session: { currentCompanyId: w.companyId }, query } as Request,
        {} as Response
      );
      expect(figures.done).toBe(false);
      if (!figures.done) expect(figures.forUsTotal - figures.onUsTotal).toBeCloseTo(period.netPosition, 2);
      await changeManagementPeriod(w.companyId, actor, {
        action: "reopen",
        expectedRevision: 1,
        reason: "Authorized test reopen",
      });
      expect(await count()).toEqual([{ n: before[0].n + 2 }]);
    });
  }, 60000);
});

import { correctClosedPayrollTx } from "../server/services/payroll/closedPayrollCorrection";
import { correctClosedOffloadCostTx } from "../server/services/containers/closedOffloadCostCorrection";
import { companyStockValuationAsOf } from "../server/services/inventory/stock-valuation/stockValuation";
describe("dated payroll and landed cost corrections", () => {
  it("keeps payroll deductions and source rows unchanged; posts the exact funding/expense difference", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "PCASH", "Cash"),
        otherCash = await ledger(w, "PCASH2", "Cash");
      const expense = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,opening_balance_side,active) VALUES($1,'SALARY_EXPENSE','Salary Expense','Expense',0,'Dr',true) RETURNING id",
        [w.companyId]
      );
      const emp = await w.one(
        "INSERT INTO employees(company_id,code,first_name,last_name,join_date,monthly_salary) VALUES($1,$2,'Test','Worker','2026-01-01',1000) RETURNING id",
        [w.companyId, w.tag + "WORKER"]
      );
      const run = await w.one(
        "INSERT INTO erp_payroll_runs(company_id,status,date,payment_account_id,created_at,paid_at) VALUES($1,'PAID','2026-01-15',$2,'2026-01-15','2026-01-15') RETURNING id",
        [w.companyId, cash]
      );
      await w.q(
        "INSERT INTO erp_payroll_run_items(run_id,employee_id,employee_name,base_salary,deduction,payroll_deduction,net_pay) VALUES($1,$2,'Test Worker',1000,100,50,850)",
        [run, emp]
      );
      const advance = await w.one(
        "INSERT INTO salary_advances(company_id,employee_id,advance_date,amount,remaining_balance,fully_paid) VALUES($1,$2,'2026-01-01',200,100,false) RETURNING id",
        [w.companyId, emp]
      );
      await w.q(
        "INSERT INTO salary_advance_deductions(salary_advance_id,payroll_month,deduction_amount,created_at) VALUES($1,'2026-01',100,'2026-01-15')",
        [advance]
      );
      const paid = await db.transaction((tx) =>
        postErpVoucherTx(tx, {
          companyId: w.companyId,
          voucherNumber: "SAL-" + run + "-1",
          voucherType: "Payment",
          voucherDate: "2026-01-15",
          currency: "USD",
          lines: [
            { ledgerAccountId: expense, debit: "850" },
            { ledgerAccountId: cash, credit: "850" },
          ],
          source: { type: "erp-payroll-run", id: run },
          actor: { userId: w.userId, username: w.username },
        })
      );
      await closeBooks(w, "2026-01-31");
      const original = () =>
        Promise.all([
          w.q("SELECT * FROM erp_payroll_run_items WHERE run_id=$1", [run]),
          w.q("SELECT * FROM salary_advances WHERE id=$1", [advance]),
          w.q("SELECT * FROM salary_advance_deductions WHERE salary_advance_id=$1", [advance]),
          w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [paid.voucher.id]),
        ]);
      const before = await original(),
        actor = { role: "Admin", userId: w.userId, username: w.username };
      const correct = (salary: string, expectedRevision: number, paymentAccountId?: number) =>
        db.transaction((tx) =>
          correctClosedPayrollTx(tx, {
            companyId: w.companyId,
            runId: run,
            actor,
            reason: "Verified salary payment correction",
            expectedRevision,
            items: [{ employeeId: emp, baseSalary: salary }],
            paymentAccountId,
          })
        );
      const result = await correct("1100", 0);
      expect(result).toMatchObject({ changed: true, delta: "100.00", totalNet: "950.00", revision: 1 });
      expect(await original()).toEqual(before);
      await expect(correct("1200", 0)).rejects.toMatchObject({ code: "STALE_DOCUMENT" });
      const moved = (await correct("1050", 1, otherCash)) as Awaited<ReturnType<typeof correct>> & {
        voucherId: number | null;
      };
      expect(moved).toMatchObject({ changed: true, delta: "-50.00", totalNet: "900.00", revision: 2 });
      expect(await original()).toEqual(before);
      const balances = await w.q(
        "SELECT ledger_account_id AS id,SUM(debit_amount-credit_amount)::text AS amount FROM voucher_entries WHERE company_id=$1 AND ledger_account_id IN ($2,$3,$4) GROUP BY ledger_account_id",
        [w.companyId, expense, cash, otherCash]
      );
      const by = new Map(balances.map((r) => [Number(r.id), Number(r.amount)]));
      expect(by.get(expense)).toBe(900);
      expect(by.get(cash)).toBe(0);
      expect(by.get(otherCash)).toBe(-900);
      const read = await w.agent.get("/api/payroll/runs");
      expect(read.status, read.text).toBe(200);
      expect(read.body.find((r: { id: number }) => r.id === run)).toMatchObject({
        totalNet: "900.00",
        managementCorrection: { revision: 2 },
      });
      await expect(
        db.transaction((tx) => tx.execute(sql`UPDATE vouchers SET total_amount=1 WHERE id=${moved.voucherId}`))
      ).rejects.toThrow();
      await expect(
        db.transaction((tx) =>
          tx.execute(
            sql`INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES(${w.companyId},${moved.voucherId},${expense},1,0)`
          )
        )
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
      await expect(
        db.transaction((tx) => tx.execute(sql`UPDATE erp_payroll_run_items SET base_salary=1 WHERE run_id=${run}`))
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
    });
  }, 60000);
  it("allocates landing-charge changes to verified remaining stock and sold cost, preserving historical stock", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "CCASH", "Cash"),
        expense = await ledger(w, "CDUTY", "Expense");
      const sup = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2::varchar,'Test supplier',$2::varchar||'@example.test') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const item = await w.one(
        "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Cost SKU','PCS') RETURNING id",
        [w.companyId, w.tag + "COST"]
      );
      const cn = w.tag + "CNT";
      const container = await w.one(
        "INSERT INTO containers(company_id,container_number,supplier_id,status,import_date,offload_date,items_total,charges_total,grand_total) VALUES($1,$2,$3,'OFFLOADED','2026-01-01','2026-01-15',600,0,600) RETURNING id",
        [w.companyId, cn, sup]
      );
      const offload = await w.one(
        "INSERT INTO container_offloads(container_id,location_id,total_bales,additional_cost_per_bale,duties,total_charges,offloaded_at,optional) VALUES($1,$2,10,10,100,100,'2026-01-15',false) RETURNING id",
        [container, w.locationId]
      );
      await w.q(
        "INSERT INTO container_offload_items(offload_id,stock_item_id,quantity,rate,total_value,value_moved,cogs_variance) VALUES($1,$2,10,70,700,700,0)",
        [offload, item]
      );
      await w.q(
        "INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES($1,$2,$3,4,70,280)",
        [w.companyId, w.locationId, item]
      );
      const charge = await db.transaction((tx) =>
        postErpVoucherTx(tx, {
          companyId: w.companyId,
          voucherNumber: "DUTY-" + cn + "-1",
          voucherType: "Payment",
          voucherDate: "2026-01-15",
          currency: "USD",
          lines: [
            { ledgerAccountId: expense, debit: "100" },
            { ledgerAccountId: cash, credit: "100" },
          ],
          source: { type: "container-offload-charge", id: w.companyId + ":" + container + ":DUTY" },
          actor: { userId: w.userId, username: w.username },
        })
      );
      await closeBooks(w, "2026-01-31");
      const before = await companyStockValuationAsOf(db, w.companyId, "2026-01-31");
      const source = await w.q("SELECT * FROM container_offload_items WHERE offload_id=$1", [offload]);
      const actor = { role: "Admin", userId: w.userId, username: w.username };
      const correct = (newAmount: string, expectedRevision: number, quantity = "4") =>
        db.transaction((tx) =>
          correctClosedOffloadCostTx(tx, {
            companyId: w.companyId,
            offloadId: offload,
            voucherId: charge.voucher.id,
            actor,
            reason: "Verified inventory allocation",
            newAmount,
            expectedRevision,
            allocations: [{ stockItemId: item, locationId: w.locationId, quantity }],
          })
        );
      await expect(correct("150", 0, "5")).rejects.toThrow();
      expect(
        Number((await w.q("SELECT total_value FROM inventory WHERE stock_item_id=$1", [item]))[0].total_value)
      ).toBe(280);
      const result = await correct("150", 0);
      expect(result).toMatchObject({
        changed: true,
        delta: "50.00",
        stockDelta: "20.00",
        soldDelta: "30.00",
        revision: 1,
      });
      expect(
        Number((await w.q("SELECT total_value FROM inventory WHERE stock_item_id=$1", [item]))[0].total_value)
      ).toBe(300);
      expect(await w.q("SELECT * FROM container_offload_items WHERE offload_id=$1", [offload])).toEqual(source);
      expect((await companyStockValuationAsOf(db, w.companyId, "2026-01-31")).total).toBe(before.total);
      await expect(correct("200", 0)).rejects.toMatchObject({ code: "STALE_DOCUMENT" });
      expect(await correct("125", 1)).toMatchObject({ delta: "-25.00", stockDelta: "-10.00", soldDelta: "-15.00" });
      const read = await w.agent.get("/api/offloads/" + offload);
      expect(read.status, read.text).toBe(200);
      expect(read.body.liveCharges.duties).toBe(125);
      expect(
        Number((await w.q("SELECT total_value FROM inventory WHERE stock_item_id=$1", [item]))[0].total_value)
      ).toBe(290);
      await expect(
        db.transaction((tx) =>
          tx.execute(sql`UPDATE container_offload_items SET total_value=1 WHERE offload_id=${offload}`)
        )
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
      await expect(
        db.transaction((tx) =>
          tx.execute(
            sql`UPDATE inventory_value_movements SET value_delta=1 WHERE company_id=${w.companyId} AND source_type=\'management-container-cost\'`
          )
        )
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
    });
  }, 60000);
});
