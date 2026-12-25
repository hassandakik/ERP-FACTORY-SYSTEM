/** Factory pages and saves met by a failing query: the caller hears about it and nothing is stored. */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { ledgerOf } from "./helpers/money99aVoucher";
import { expectFailures, rowCounts } from "./helpers/money99dOutage";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";

async function yard(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const supplier = await insert("factory_suppliers", {
    company_id,
    name: "Rags",
    current_raw_material_cost_per_kg_usd: 2,
  });
  const container = await insert("factory_containers", {
    company_id,
    container_number: "RC-1",
    supplier_id: supplier,
    status: "OFFLOADED",
  });
  const rawStock = await insert("factory_raw_stock", {
    company_id,
    container_id: container,
    received_kg: 100,
    used_kg: 40,
    cost_per_kg: 2,
  });
  const cash = await ledgerOf(w, "TILL", "Cash");
  const cost = await ledgerOf(w, "COST", "Expense");
  const worker = await insert("factory_workers", { company_id, full_name: "Ada", active: true });
  const employee = await insert("employees", {
    company_id,
    code: `${w.tag}E`,
    first_name: "Ada",
    last_name: "B",
    join_date: "2026-01-01",
    monthly_salary: "100",
    employee_type: "Employee",
  });
  return { insert, supplier, container, rawStock, cash, cost, worker, employee };
}

describe("a factory page whose query fails", () => {
  it("is not shown as an empty list", () =>
    withFactoryWorld(async (w) => {
      const s = await yard(w);
      await expectFailures(w, [
        { request: "get /api/factory/bale-ledger", statement: /factory_bales/ },
        { request: "get /api/factory/bale-ledger/details?section=sold", statement: /factory_bales/ },
        { request: "get /api/factory/raw-stock/recalc/historical-replay", statement: /factory_/ },
        { request: "get /api/factory/v5/container-plans/1/bale-scan?code=A1", statement: /factory_bales/ },
        { request: "get /api/factory/v5/location-summary?locationId=1", statement: /factory_bales/ },
        { request: "get /api/factory/v5/stock-allocation?page=1&pageSize=50", statement: /customer_proformas/ },
        {
          request: "get /api/factory/customer-orders/loading-list/priority-allocation-history?orderId=1",
          statement: /priority/,
          reply: [500, "Failed to load Priority Scan allocation history"],
        },
        { request: `get /api/factory/containers/${s.container}`, statement: /factory_containers/ },
        {
          request: `get /api/factory/employee-payroll-preview?startDate=${DAY}&endDate=${DAY}`,
          statement: /employees/,
        },
        {
          request: `get /api/factory/staff-tracking/production-bonuses/payments?start=${DAY}&end=${DAY}`,
          statement: /factory_/,
          reply: [500, "Unable to complete production bonus payment"],
        },
        {
          request: `get /api/factory/production-target-bonuses/weekly-payments?start=${DAY}&end=${DAY}`,
          statement: /factory_/,
          reply: [500, "Unable to complete weekly bonus payment"],
        },
      ]);
    }));
});

describe("a factory save the database fails", () => {
  it("is reported and leaves no rows", () =>
    withFactoryWorld(async (w) => {
      const s = await yard(w);
      const advance = await s.insert("factory_worker_advances", {
        company_id: w.companyId,
        worker_id: s.worker,
        amount: 10,
        remaining_balance: 10,
        advance_date: DAY,
        fully_paid: false,
        repayment_type: "FULL",
      });
      const tables = ["vouchers", "factory_raw_stock", "factory_containers", "factory_worker_advances"] as const;
      const before = await rowCounts(w, tables);
      const cashAccountId = s.cash;
      await expectFailures(w, [
        {
          request: "post /api/insurance/extra-charges",
          body: {
            voucherDate: DAY,
            amount: "5",
            debitAccountId: s.cost,
            creditAccountId: s.cash,
            clientRequestId: "6f1c9a52-6d1f-4a35-9a94-0a1b9d5f7c10",
          },
          statement: /from "ledger_accounts"/,
        },
        {
          request: "post /api/factory/raw-stock/fixed-production-planner/save",
          body: { allocations20t: { [String(s.supplier)]: 1 }, expectedRevision: 0 },
          statement: /factory_fixed_production_plans/,
        },
        {
          request: "post /api/factory/raw-stock/fixed-production-planner/unlock",
          body: { expectedRevision: 1 },
          statement: /factory_fixed_production_plans/,
        },
        {
          request: "post /api/factory/advances/bulk-update-cash-account",
          body: { advanceIds: [advance], cashAccountId },
          statement: /factory_worker_advances/,
        },
        {
          request: "post /api/factory/containers/bulk-delete",
          body: { ids: [s.container] },
          statement: /factory_containers/,
        },
        {
          request: "post /api/factory/raw-stock/deduct-received",
          body: { supplierId: s.supplier, kg: 5, costPerKg: 2, txDate: DAY },
          statement: /factory_raw_stock/,
        },
        {
          request: "post /api/factory/raw-stock/adjustment",
          body: { type: "ADD", kg: 5, costPerKg: 2, supplierId: s.supplier, date: DAY },
          statement: /insert into "factory_/,
        },
        { request: "post /api/factory/raw-stock/recalc-opening", statement: /factory_raw_stock/ },
        {
          request: "post /api/factory/containers/import-excel",
          body: { rows: [{ containerNumber: "X1" }] },
          statement: /factory_suppliers/,
        },
        { request: "post /api/factory/loading-agents", body: { name: "Agent" }, statement: /factory_loading_agents/ },
        { request: `delete /api/factory/raw-stock/opening-balance/${s.rawStock}`, statement: /factory_raw_stock/ },
        { request: "post /api/factory/raw-stock/recalculate-bale-costs", body: {}, statement: /factory_/ },
        { request: "post /api/factory/raw-stock/recalculate-used", body: {}, statement: /factory_raw_stock/ },
        {
          request: "post /api/factory/advances/post-repayment-vouchers",
          body: { cashAccountId, repaymentDate: DAY },
          statement: /factory_/,
        },
        {
          request: "post /api/factory/advances/repay-by-month",
          body: { cashAccountId, repaymentDate: DAY, month: "2026-05" },
          statement: /factory_/,
        },
        {
          request: "post /api/factory/payrolls/preview",
          body: { workerIds: [s.worker], periodStart: DAY, periodEnd: DAY },
          statement: /factory_workers/,
        },
        {
          request: "post /api/factory/payrolls/preview-excel",
          body: { periodStart: DAY, periodEnd: DAY, rows: [] },
          statement: /companies/,
        },
        {
          request: "post /api/factory/payrolls/payment-summary-pdf",
          body: { payrollIds: [1] },
          statement: /factory_payrolls/,
        },
        {
          request: "post /api/factory/payroll/generate",
          body: { startDate: DAY, endDate: DAY },
          statement: /factory_/,
        },
        {
          request: "post /api/factory/advances/post-accounting",
          body: { cashAccountId },
          statement: /factory_worker_adv/,
        },
        {
          request: `patch /api/factory/advances/${advance}`,
          body: { notes: "x" },
          statement: /factory_worker_advances/,
        },
        {
          request: "post /api/factory/advances/bulk",
          body: { cashAccountId, advanceDate: DAY, items: [{ workerId: s.worker, amount: 5 }] },
          statement: /insert into "factory_worker_advances"/,
        },
        {
          request: "post /api/factory/employees/bulk-payroll",
          body: { date: DAY, deposits: [{ employeeId: s.employee, amount: 5 }] },
          statement: /employees/,
        },
        {
          request: "post /api/factory/worker-bonuses",
          body: { workerId: s.worker, bonusDate: DAY, amount: 5 },
          statement: /insert into worker_bonuses/i,
        },
        {
          request: "post /api/factory/employee-advances",
          body: { employeeId: s.employee, advanceDate: DAY, amount: 5, cashAccountId },
          statement: /employees/,
        },
        {
          request: "post /api/factory/v3/loads",
          body: { proformaId: 1, loadName: "L", expectedLoadDate: DAY },
          statement: /factory_v3_loads/,
        },
        {
          request: "post /api/factory/shipping-container-rows",
          body: { customerOrderId: 1, orderDate: DAY },
          statement: /customer_orders/,
          reply: "refused",
        },
        { request: "post /api/factory/raw-stock/recalc/apply-all-safe", statement: /factory_/ },
        {
          request: "post /api/factory/raw-stock/recalc/historical-replay/apply",
          body: { supplierIds: [s.supplier] },
          statement: /factory_/,
        },
      ]);
      expect(await rowCounts(w, tables)).toEqual(before);
    }));
});
