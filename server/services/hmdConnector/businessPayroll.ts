import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { factoryPayrolls, factoryWorkers } from "@shared/schema";
import { and, eq, gte, lte } from "drizzle-orm";
import { openPeriodRevision } from "./accountingMutationSupport";
import { generateFactoryPayrollBatch } from "../payroll/factoryPayrollGenerationService";
import { validateFactoryPayrollGenerationDates } from "../payroll/factoryPayrollGenerationPolicy";
import { updateFactoryPayroll } from "../payroll/factoryPayrollUpdate";
import { toMoney } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const date = { type: "string", minLength: 10, maxLength: 10 } as const;
const amount = { type: "string", minLength: 1, maxLength: 14 } as const;
export const payrollSchemas = {
  create: closedObject({
    startDate: date,
    endDate: date,
    txDate: date,
    expected: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      items: closedObject({ workerId: id, netSalary: amount, advances: amount, bonuses: amount }),
    },
  }),
  edit: closedObject({ payrollId: id, txDate: date, deductions: amount, overtimePay: amount, expectedNet: amount }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
function money(s: string) {
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(s)) reject();
  return toMoney(s);
}
async function preparePayrollWindow(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof payrollSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { txDate } = input as { txDate: string };
  validateFactoryPayrollGenerationDates(txDate, txDate, txDate);
  await openPeriodRevision(tx, companyId, txDate);
  await db.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", ["factory-payroll-company:" + companyId]);
  return { userId, companyId, action, input, tx, actor, txDate };
}
async function editDraftPay({ companyId, input, tx, actor, txDate }: Awaited<ReturnType<typeof preparePayrollWindow>>) {
  const { payrollId, deductions, overtimePay, expectedNet } = input as {
    payrollId: number;
    deductions: string;
    overtimePay: string;
    expectedNet: string;
  };
  const [p] = await tx
    .select()
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.companyId, companyId), eq(factoryPayrolls.id, payrollId)))
    .for("update");
  if (
    !p ||
    p.status !== "DRAFT" ||
    (money(deductions).eq(toMoney(p.deductions)) && money(overtimePay).eq(toMoney(p.overtimePay)))
  )
    reject();
  const net = toMoney(p.netSalary)
    .plus(toMoney(p.deductions))
    .minus(money(deductions))
    .minus(toMoney(p.overtimePay))
    .plus(money(overtimePay));
  if (!net.eq(money(expectedNet))) reject();
  await openPeriodRevision(tx, companyId, p.periodEnd);
  const [worker] = await tx
    .select({ id: factoryWorkers.id })
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.id, p.workerId)))
    .for("share");
  if (!worker) reject();
  async function apply() {
    const saved = await updateFactoryPayroll(tx, {
      companyId,
      id: payrollId,
      changes: { deductions, overtimePay },
      clientDate: txDate,
      actor,
    });
    if (!net.eq(toMoney(saved.netSalary)) || saved.status !== "DRAFT" || !toMoney(saved.bonuses).eq(toMoney(p.bonuses)))
      reject();
    return "payroll-edit-" + companyId + "-" + payrollId;
  }
  return {
    summary: { worker: p.workerId, periodEnd: p.periodEnd, from: p.netSalary, to: expectedNet },
    revision: JSON.stringify(p),
    apply,
  };
}
async function lockPayrollWorkers({
  companyId,
  input,
  tx,
  txDate,
  userId,
  actor,
}: Awaited<ReturnType<typeof preparePayrollWindow>>) {
  const { startDate, endDate, expected } = input as {
    startDate: string;
    endDate: string;
    expected: { workerId: number; netSalary: string; advances: string; bonuses: string }[];
  };
  validateFactoryPayrollGenerationDates(startDate, endDate, txDate);
  if (Date.parse(endDate) - Date.parse(startDate) > 366 * 86400000) reject();
  await openPeriodRevision(tx, companyId, endDate);
  const workers = await tx
    .select({
      id: factoryWorkers.id,
      base: factoryWorkers.baseSalary,
      salaryType: factoryWorkers.salaryType,
      kg: factoryWorkers.perKgRate,
      bale: factoryWorkers.perBaleRate,
      overtime: factoryWorkers.overtimeRate,
    })
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true)))
    .orderBy(factoryWorkers.id)
    .for("share");
  const byId = new Map(expected.map((e) => [e.workerId, e]));
  if (byId.size !== expected.length || workers.length !== expected.length || workers.some((w) => !byId.has(w.id)))
    reject();
  if (
    (
      await tx
        .select({ id: factoryPayrolls.id })
        .from(factoryPayrolls)
        .where(
          and(
            eq(factoryPayrolls.companyId, companyId),
            lte(factoryPayrolls.periodStart, endDate),
            gte(factoryPayrolls.periodEnd, startDate)
          )
        )
        .limit(1)
    ).length
  )
    reject();
  return { userId, companyId, tx, actor, txDate, startDate, endDate, expected, workers, byId };
}
export async function payrollPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof payrollSchemas,
  input: Json
) {
  const payrollWindowState = await preparePayrollWindow(db, userId, companyId, action, input);
  if (action === "edit") return editDraftPay(payrollWindowState);
  const payrollWorkersState = await lockPayrollWorkers(payrollWindowState);
  const { tx, actor, txDate, startDate, endDate, expected, workers, byId } = payrollWorkersState;
  const total = expected.reduce((sum, e) => sum.plus(money(e.netSalary)), toMoney(0));
  async function apply() {
    const result = await generateFactoryPayrollBatch(
      { companyId, startDate, endDate, txDate, createdBy: userId },
      undefined,
      tx
    );
    if (result.replayed || result.createdCount !== expected.length || result.payrolls.length !== expected.length)
      reject();
    for (const p of result.payrolls) {
      const e = byId.get(p.workerId);
      if (
        !e ||
        !toMoney(p.netSalary).eq(money(e.netSalary)) ||
        !toMoney(p.advances).eq(money(e.advances)) ||
        !toMoney(p.bonuses).eq(money(e.bonuses))
      )
        reject();
    }
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "factory_payrolls",
        recordId: result.payrolls[0].id,
        recordIdentifier: startDate + " to " + endDate,
        changes: { createdCount: { new: result.createdCount }, net: { new: total.toFixed(2) } },
      },
      tx
    );
    return "payroll-create-" + companyId + "-" + result.payrolls[0].id;
  }
  return {
    summary: { startDate, endDate, workers: expected.length, totalNet: total.toFixed(2) },
    revision: JSON.stringify(workers),
    apply,
  };
}
