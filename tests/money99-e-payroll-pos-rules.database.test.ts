/** Payroll, point of sale and container cost rules that refuse a changed or foreign record. */
import { MoneyDecimal } from "../server/lib/money";
import { expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { readContainerPoItems } from "../server/services/containers/containerItemsSource";
import { exactAmount } from "../server/services/containers/reviewedStockRevaluation";
import { buildItemMap } from "../server/services/containers/offload-lifecycle/types";
import { restoreRunAdvanceDeductionsTx } from "../server/services/payroll/advanceDeductionSources";
import { markWorkerDeductionsApplied } from "../server/services/payroll/applyAdvanceDeductions";
import { loadErpPayrollRun, payErpPayrollRun } from "../server/services/payroll/erpPayrollRunUpdate";
import {
  calculateFactoryPayroll,
  validateFactoryPayrollGenerationDates,
  type FactoryPayrollCalculationInput,
} from "../server/services/payroll/factoryPayrollGenerationPolicy";
import {
  FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED,
  resolveFactoryPayrollPaymentAccountTx,
} from "../server/services/payroll/factoryPayrollPaymentVoucher";
import {
  beginReassignmentTx,
  lockReassignableDeductionTx,
} from "../server/services/payroll/lockReassignableDeductionTx";
import {
  PayrollPeriodOverlapError,
  type ExistingPayrollPeriod,
} from "../server/services/payroll/payrollPeriodOverlapPolicy";
import { restorePosSaleInventoryForReversal } from "../server/services/pos/edit/reverseOriginalSaleInventory";
import { updateVoucherRecord } from "../server/services/pos/edit/updateSaleVoucher";
import { readPosContainerItems } from "../server/services/pos/readPosContainerItems";
import { resolvePosContainerPoIds } from "../server/services/pos/resolvePosContainerPoIds";
import { erpPayrollWorld } from "./helpers/money99CPayroll";
import { whileChanging } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });

/** What a handler answered through the response it was given. */
function reply() {
  const sent: { status?: number; message?: string } = {};
  const res = {
    status(code: number) {
      sent.status = code;
      return res;
    },
    json(body: { message: string }) {
      sent.message = body.message;
      return res;
    },
  };
  return { sent, res: res as object as Parameters<typeof readPosContainerItems>[2] };
}

it("payroll dates must exist in the calendar, and an unknown pay type earns no base pay", () => {
  expect(() => validateFactoryPayrollGenerationDates("2026-02-30", "2026-03-01", "2026-03-01")).toThrow(
    "startDate is invalid"
  );
  const input: FactoryPayrollCalculationInput = {
    salaryType: "Per Hour",
    baseSalary: 500,
    perBaleRate: 1,
    perKgRate: 1,
    overtimeRate: 0,
    startDate: "2026-03-01",
    endDate: "2026-03-31",
    attendanceStatuses: [],
    baleWeightsKg: [],
    outstandingAdvance: 0,
  };
  expect(calculateFactoryPayroll(input).basePay).toBe(0);
  const row = (workerId: number) => ({ workerId }) as ExistingPayrollPeriod;
  expect(new PayrollPeriodOverlapError([row(9), row(2), row(9)]).message).toContain("worker(s) 2, 9.");
});

it("only an administrator reassigns a deduction, and only a recorded one that is not a correction", async () => {
  await erp(async (w) => {
    const p = await erpPayrollWorld(w);
    const employee = await p.employee("E1");
    const begin = (role: string) =>
      inTx((tx) =>
        beginReassignmentTx(tx, {
          companyId: w.companyId,
          reason: "Wrong worker",
          actor: { role, userId: w.userId, username: w.username },
        } as Parameters<typeof beginReassignmentTx>[1])
      );
    await expect(begin("POS")).rejects.toThrow("An authorized administrator must reassign deductions.");
    const lock = (id: number) => inTx((tx) => lockReassignableDeductionTx(tx, w.companyId, id));
    await expect(lock(-1)).rejects.toThrow("Choose a recorded positive deduction of this company.");

    const { id: run, itemIds } = await p.run(
      "2026-01-31",
      [{ employeeId: employee, base: "1000", advance: "50", net: "950" }],
      "PAID"
    );
    const advance = await w.s.insert("salary_advances", {
      company_id: w.companyId,
      employee_id: employee,
      advance_date: "2026-01-10",
      amount: "100",
      remaining_balance: "50",
    });
    const deduct = (amount: string) =>
      w.s.insert("salary_advance_deductions", {
        salary_advance_id: advance,
        deduction_amount: amount,
        payroll_month: "2026-01",
      });
    const source = (deduction_id: number, source_kind: string) =>
      asStoredEvidence(w, () =>
        w.q(
          `INSERT INTO salary_advance_deduction_sources(deduction_id,company_id,employee_id,source_kind,payroll_run_id,payroll_run_item_id,correction_revision,evidence,linked_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,'e','tester')`,
          [deduction_id, w.companyId, employee, source_kind, run, itemIds[0], source_kind === "correction" ? 1 : null]
        )
      );
    await source(await deduct("50"), "payroll");
    const corrected = await deduct("10");
    await source(corrected, "correction");
    await expect(lock(corrected)).rejects.toThrow(
      "A payroll correction row is changed through its payroll correction."
    );
    await expect(inTx((tx) => restoreRunAdvanceDeductionsTx(tx, w.companyId, run))).rejects.toThrow(
      "This payroll run has posted deduction corrections; use the closed payroll correction workflow."
    );
    const [left] = await w.q("SELECT remaining_balance::float8 AS left FROM salary_advances WHERE id=$1", [advance]);
    expect(left).toEqual({ left: 50 });
  });
});

it("a payroll run that changed while it was being paid is not paid", async () => {
  await erp(async (w) => {
    const p = await erpPayrollWorld(w);
    const employee = await p.employee("E1");
    const item = { employeeId: employee, base: "1000", net: "1000" };
    const pay = async (change: [string, unknown[]], runId: number) =>
      whileChanging(w, /from "erp_payroll_runs".*for update/, change, () =>
        payErpPayrollRun({
          companyId: w.companyId,
          runId,
          paymentAccountId: p.cash,
          actor: { userId: w.userId, username: w.username },
        } as object as Parameters<typeof payErpPayrollRun>[0])
      );
    const first = await p.run("2026-01-31", [item]);
    await expect(pay(["UPDATE erp_payroll_runs SET notes='x' WHERE id=$1", [first.id]], first.id)).rejects.toThrow(
      "Payroll run changed; refresh before paying."
    );
    const second = await p.run("2026-02-28", [item]);
    await expect(
      pay(["UPDATE erp_payroll_run_items SET net_pay=900 WHERE run_id=$1", [second.id]], second.id)
    ).rejects.toThrow("Payroll items changed; refresh before paying.");
    expect((await loadErpPayrollRun(w.companyId, second.id)).status).toBe("DRAFT");
    await expect(
      inTx((tx) => markWorkerDeductionsApplied(tx, w.companyId, second.id, new Map([[employee, [-1]]])))
    ).rejects.toThrow("Pending worker deductions changed before posting.");
  });
});

it("a payroll is paid from an account other than Payroll Payable", async () => {
  await erp(async (w) => {
    const payable = await ledgerOf(w, "PAYABLE", "Liability");
    const resolve = (raw: unknown) =>
      inTx((tx) => resolveFactoryPayrollPaymentAccountTx(tx, w.companyId, raw, payable));
    for (const raw of [undefined, "", "abc"])
      await expect(resolve(raw)).rejects.toThrow(FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED);
    await expect(resolve(payable)).rejects.toThrow("The paying account cannot be the Payroll Payable account");
  });
});

it("a point of sale sees a linked container only through one active trade", async () => {
  await erp(async (w) => {
    const owner = await w.one("INSERT INTO companies(name,code) VALUES($1,$2) RETURNING id", [
      `${w.tag} O`,
      `${w.tag}O`.slice(-10),
    ]);
    const container = { id: 9_000_002, companyId: owner } as Parameters<typeof resolvePosContainerPoIds>[0];
    const none = reply();
    expect(await resolvePosContainerPoIds(container, w.companyId, none.res)).toBeNull();
    expect(none.sent).toEqual({ status: 404, message: "Container not found" });
    const partner = reply();
    expect(await readPosContainerItems({ ...container, id: -5 }, w.companyId, partner.res)).toBeNull();
    expect(partner.sent).toEqual({ status: 404, message: "Container not found" });
  });
});

it("a sale's stock comes back only for a positive quantity into a place that held it", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const restore = (quantity: number) =>
      inTx((tx) =>
        restorePosSaleInventoryForReversal(tx, {
          companyId: w.companyId,
          locationId: w.locationId,
          stockItemId: item,
          quantity,
          voucherId: 1,
        })
      );
    await expect(restore(0)).rejects.toMatchObject({ code: "POS_SALE_REVERSAL_QUANTITY_INVALID" });
    await expect(restore(2)).rejects.toMatchObject({ code: "POS_SALE_REVERSAL_INVENTORY_MISSING" });
    const shop = await w.s.place("Shop");
    const voucherId = await w.s.voucher("Sales", { location_id: w.locationId });
    const change = {
      voucherId,
      description: "",
      grandTotal: 12,
      locationChanged: true,
      targetLocationId: shop,
      oldLocationId: w.locationId,
      isCreditSale: false,
    };
    await inTx((tx) => updateVoucherRecord(tx, change));
    expect(
      await w.q("SELECT location_id, total_amount::float8 AS total, description FROM vouchers WHERE id=$1", [voucherId])
    ).toEqual([{ location_id: shop, total: 12, description: null }]);
  });
});

it("container costs: repeated items add up, items without a code are counted, amounts are exact text", async () => {
  const line = { stockItemId: 4, quantity: "2", rate: "3" };
  const total = buildItemMap([line, { ...line, rate: "5" }]).get(4);
  expect([total?.totalQuantity.toNumber(), total?.weightedRateSum.toNumber()]).toEqual([4, 16]);
  expect(() => exactAmount("-1", 2)).toThrow("Enter a non-negative exact amount.");
  expect(exactAmount("1.50", 2).eq(new MoneyDecimal("1.5"))).toBe(true);
  await erp(async (w) => {
    const supplier_id = await w.s.supplier();
    const container_id = await w.s.container({ supplier_id });
    const po_id = await w.s.insert("purchase_orders", {
      company_id: w.companyId,
      container_id,
      supplier_id,
      po_number: `${w.tag}P`,
    });
    const add = (stock_item_id: number) =>
      w.s.insert("po_line_items", { po_id, stock_item_id, item_name: "B", quantity: "1", rate: "1", line_total: "1" });
    await add(await w.s.item("Shirts"));
    await add(await w.s.item("No code", { code: " " }));
    const read = await readContainerPoItems(container_id, w.companyId);
    expect([read.rows.length, read.skipped]).toEqual([1, 1]);
  });
});
