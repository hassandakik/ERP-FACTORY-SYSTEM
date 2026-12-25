/** Factory records behind costs and wages: what is stored, summed or refused. Everything is rolled back. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { factoryContainers } from "../shared/schema";
import { db } from "../server/db";
import { toMoney } from "../server/lib/money";
import { createEmployeeAdvance } from "../server/services/factory/employeeAdvancePosting";
import { recordEmployeeAdvanceRepayment } from "../server/services/factory/employeeAdvanceRepayment";
import { getFactoryCostingConsistencyReport } from "../server/services/factory/factoryCostingConsistencyService";
import { factorySourceVoucherIdsTx } from "../server/services/factory/factory-voucher-posting/factoryVoucherPostingHelpers";
import { isFullyCorrect } from "../server/services/factory/raw-stock-recalc/applyIsFullyCorrect";
import { loadCorrectedCosts } from "../server/services/factory/raw-stock-recalc/correctedSourceCosts";
import { loadWorkerInputs } from "../server/services/payroll/loadWorkerInputs";
import { resolveFactoryWorkerExpenseLedger } from "../server/services/payroll/resolveFactoryWorkerExpenseLedger";
import { createBaleTransferItem, updateBaleTransferItem } from "../server/storage/factory/transfers";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, linesOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MONDAY = "2026-06-15";
const factoryRows = (w: FactoryWorld) => {
  const insert = rowInserter(w.one);
  return (table: string, values: Row = {}) => insert(table, { company_id: w.companyId, ...values });
};

it("a container's corrected cost counts every charge line and only its newest commission", async () => {
  await withFactoryWorld(async (w) => {
    const add = factoryRows(w);
    const container_id = await add("factory_containers", {
      container_number: `${w.tag}C`,
      actual_received_kg: "100",
      rate_per_kg: "1",
      currency_code: "USD",
      status: "OFFLOADED",
    });
    const usd = { container_id, currency_code: "USD" };
    for (const amount of ["10", "20"])
      await add("factory_offload_additional_charges", { ...usd, amount, amount_usd: amount, description: "Truck" });
    for (const amount of ["5", "15"])
      await add("factory_container_other_charges", { ...usd, amount, description: "Port" });
    for (const total of ["40", "50"])
      await add("factory_container_commissions", {
        ...usd,
        commission_rate: total,
        commission_total: total,
        commission_total_usd: total,
        commission_type: "FIXED",
        person_name: "Agent",
      });
    const [container] = await db.select().from(factoryContainers).where(eq(factoryContainers.id, container_id));
    const costs = await loadCorrectedCosts([container_id], [{ container }]);
    // 100 goods + 30 additional + 20 other + 50 newest commission over 100 kg.
    expect(costs.get(container_id)).toEqual({ costPerKgUsd: 2, fxUnresolved: false });

    const next = { costPerKg: 2, costPerKgUsd: 2, totalCost: 200, totalUsd: 200, fxUnresolved: false };
    const snapshot = { finalPayableAmount: "200", finalPayableAmountUsd: "200", ratePerKgUsd: "2" };
    const correct = () =>
      db.transaction((tx) => isFullyCorrect(tx, container_id, next, snapshot, { costPerKg: "2", costPerKgUsd: "2" }));
    expect(await correct()).toBe(true);
    const batch = await add("factory_mix_batches", { batch_code: `${w.tag}M` });
    const source = await asStoredEvidence(w, () =>
      rowInserter(w.one)("factory_mix_batch_sources", {
        mix_batch_id: batch,
        container_id,
        weight_kg: "10",
        cost_per_kg: "2",
        total_cost: "19",
      })
    );
    expect(await correct()).toBe(false);
    await asStoredEvidence(w, () => w.q("UPDATE factory_mix_batch_sources SET total_cost='20' WHERE id=$1", [source]));
    expect(await correct()).toBe(true);
  });
});

it("a mix whose source weight cannot be costed is reported, not skipped", async () => {
  await withFactoryWorld(async (w) => {
    const batch = await factoryRows(w)("factory_mix_batches", {
      batch_code: `${w.tag}M`,
      cost_per_kg: "3",
      total_cost: "30",
    });
    await asStoredEvidence(w, () =>
      rowInserter(w.one)("factory_mix_batch_sources", { mix_batch_id: batch, weight_kg: "-10", cost_per_kg: "3" })
    );
    const report = await getFactoryCostingConsistencyReport(w.companyId);
    expect(report.batchMismatches).toEqual([
      expect.objectContaining({
        batchId: batch,
        storedTotalCost: "30.0000000",
        expectedTotalCost: "0",
        calculationError: expect.stringContaining("quantityKg"),
      }),
    ]);
  });
});

describe("an employee advance", () => {
  it("is paid once from an account of the company, whatever the number of retries", async () => {
    await withFactoryWorld(async (w) => {
      const employeeId = await factoryRows(w)("employees", {
        code: `${w.tag}E`,
        first_name: "Ann",
        last_name: "Lee",
        join_date: "2026-01-01",
      });
      const cash = await ledgerOf(w, "TILL", "Cash");
      const actor = { userId: w.userId };
      const give = (cashAccountId: number) =>
        createEmployeeAdvance({
          companyId: w.companyId,
          employeeId,
          advanceDate: MONDAY,
          amount: toMoney("50"),
          cashAccountId,
          notes: null,
          requestId: `${w.tag}-1`,
          actor,
        });
      expect(await give(2147483000)).toEqual({ status: 400, message: "Cash account not found" });
      const first = await give(cash);
      expect(await give(cash)).toEqual(first);
      const advances = await w.q<{ id: number; voucher_id: number }>(
        "SELECT id, voucher_id FROM employee_advances WHERE company_id=$1",
        [w.companyId]
      );
      expect(advances).toHaveLength(1);
      expect((await linesOf(w, advances[0].voucher_id)).map(([, debit, credit]) => [debit, credit])).toEqual([
        ["50.00", "0.00"],
        ["0.00", "50.00"],
      ]);
      const repayment = {
        companyId: w.companyId,
        advanceId: advances[0].id,
        repaymentDate: MONDAY,
        amount: toMoney("10"),
        cashAccountId: 2147483000,
        notes: null,
        requestId: `${w.tag}-2`,
        actor,
      };
      expect(await recordEmployeeAdvanceRepayment(repayment)).toEqual({
        status: 400,
        message: "Cash account not found",
      });
    });
  });
});

it("payroll reads a worker's attendance of the period only", async () => {
  await withFactoryWorld(async (w) => {
    const add = factoryRows(w);
    const worker_id = await add("factory_workers", { full_name: "Worker" });
    for (const attendance_date of ["2026-05-31", "2026-06-01", "2026-06-02"])
      await add("factory_attendance", { worker_id, attendance_date, status: "PRESENT" });
    const { attendanceByWorker } = await loadWorkerInputs(w.companyId, "2026-06-01", "2026-06-30", [worker_id]);
    expect(
      attendanceByWorker
        .get(worker_id)
        ?.map((row) => row.attendanceDate)
        .sort()
    ).toEqual(["2026-06-01", "2026-06-02"]);
  });
});

it("a worker in the reviewed list keeps the original salary account while it is still valid", async () => {
  await withFactoryWorld(async (w) => {
    await asStoredEvidence(w, async () => {
      await w.q(
        "INSERT INTO companies(id,code,name,company_type) VALUES(12,$1::varchar,$1::text,'factory') ON CONFLICT DO NOTHING",
        [`${w.tag}H`]
      );
      await w.q(
        `INSERT INTO ledger_accounts(id,company_id,code,name,account_type,parent_id) VALUES(4393,12,'1754','Salary','Expense',1577)
           ON CONFLICT(id) DO UPDATE SET company_id=12, code='1754', account_type='Expense', parent_id=1577, active=true, deleted_at=NULL`
      );
    });
    const resolve = () => resolveFactoryWorkerExpenseLedger(db, 12, 267, "Worker", 1577, "salary");
    expect(await resolve()).toEqual({ id: 4393 });
    await asStoredEvidence(w, () => w.q("UPDATE ledger_accounts SET active=false WHERE id=4393"));
    await expect(resolve()).rejects.toThrow();
  });
});

it("a transfer line is stored and changed, and a source's live vouchers are found by its key", async () => {
  await withFactoryWorld(async (w) => {
    const line = { transferId: 1, productionBaleId: 7, quantity: 1, weightKg: "20", costPerKg: "2", totalCost: "40" };
    const created = await asStoredEvidence(w, () => createBaleTransferItem(line));
    expect(created).toMatchObject({ productionBaleId: 7, quantity: 1 });
    expect(Number((await updateBaleTransferItem(created.id, { totalCost: "44" })).totalCost)).toBe(44);

    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const post = () =>
      voucherOf(w, [
        [cost, "10", "0"],
        [cash, "0", "10"],
      ]);
    const [live, other] = [await post(), await post()];
    await postedAs(w, live, "factory-test", "container-9:goods");
    await postedAs(w, other, "factory-test", "container-10:goods");
    const found = await db.transaction((tx) =>
      factorySourceVoucherIdsTx(tx, {
        companyId: w.companyId,
        sourceType: "factory-test",
        sourceIdPrefix: "container-9:",
      })
    );
    expect(found).toEqual([live]);
  });
});
