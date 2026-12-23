import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { erpPayrollRuns, erpPayrollRunItems } from "@shared/schema";
import { connectorTransaction } from "./connectorTransaction";
import { digest, exact, erpAdmin, lookup, mutation, one, scoped } from "./moduleSupport";
import { payrollItemRows } from "../payroll/payrollRunItems";
type Pay = { employeeId: number; salary: string; deduction: string; payrollDeduction: string; net: string };
async function run(db: PoolClient, c: number, { runId }: { runId: number }) {
  const row = await one<{ status: string; date: string }>(
    db,
    "select r.status,r.date from erp_payroll_runs r join companies c on c.id=r.company_id and c.base_currency='USD' where r.company_id=$1 and r.id=$2",
    [c, runId]
  );
  const items = (
    await db.query<Pay & { owned: boolean }>(
      `select e.id is not null as owned,i.employee_id "employeeId",i.base_salary salary,i.deduction,i.payroll_deduction "payrollDeduction",i.net_pay net from erp_payroll_run_items i join erp_payroll_runs r on r.id=i.run_id left join employees e on e.id=i.employee_id and e.company_id=r.company_id where r.company_id=$1 and r.id=$2 order by i.id limit 101`,
      [c, runId]
    )
  ).rows;
  if (!items.length || items.length > 100 || items.some((x) => !x.owned)) throw Error("Invalid payroll scope");
  return scoped(c, {
    runId,
    ...row,
    items: items.map(({ employeeId, salary, deduction, payrollDeduction, net }) => ({
      employeeId,
      salary,
      deduction,
      payrollDeduction,
      net,
    })),
    total: Decimal.sum(...items.map((i) => i.net)).toFixed(2),
  });
}
type Draft = {
  date: string;
  employeeIds: number[];
  deductions?: Pick<Pay, "employeeId" | "deduction" | "payrollDeduction">[];
  clientReference: string;
  reason: string;
};
const draft = mutation("payroll_draft", erpAdmin, async (db, c, r: Draft) => {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
    "salary-draft:" + c + ":" + r.date.slice(0, 7),
  ]);
  const people = (
    await db.query<{ id: number; name: string; salary: string }>(
      `select e.id,concat_ws(' ',e.first_name,e.last_name) name,e.monthly_salary salary from employees e join companies co on co.id=e.company_id and co.base_currency='USD' where e.company_id=$1 and e.id=any($2::int[]) and e.monthly_salary_zmw is null and e.active and e.deleted_at is null and e.monthly_salary>0 and e.join_date<=$3::date and e.employee_type='Employee'
 and not exists(select 1 from erp_payroll_run_items i join erp_payroll_runs p on p.id=i.run_id where p.company_id=e.company_id and i.employee_id=e.id and left(p.date,7)=left($3::text,7)) order by e.id for share of e`,
      [c, r.employeeIds, r.date]
    )
  ).rows;
  if (!people.length || people.length !== r.employeeIds.length) return null;
  const checked = payrollItemRows(
    people.map((p) => {
      const d = r.deductions?.find((row) => row.employeeId === p.id);
      const deduction = d?.deduction ?? "0.00",
        payrollDeduction = d?.payrollDeduction ?? "0.00";
      return {
        employeeId: p.id,
        employeeName: p.name,
        baseSalary: p.salary,
        deduction,
        payrollDeduction,
        netPay: new Decimal(p.salary).minus(deduction).minus(payrollDeduction).toFixed(2),
      };
    }),
    0
  );
  if ("invalidEmployee" in checked || checked.rows.some((row) => new Decimal(row.netPay).lte(0))) return null;
  const items = checked.rows.map((x) => ({
    employeeId: x.employeeId,
    salary: exact(x.baseSalary),
    deduction: x.deduction,
    payrollDeduction: x.payrollDeduction,
    net: exact(x.netPay),
  }));
  const total = Decimal.sum(...items.map((x) => x.net)).toFixed(2);
  const effect = {
    companyId: c,
    revision: digest(checked.rows),
    sourceKey: "payroll-draft:" + c + ":" + r.clientReference,
    date: r.date,
    items,
    total,
    status: "DRAFT",
  };
  return {
    effect,
    table: "erp_payroll_runs",
    async save() {
      const tx = connectorTransaction(db);
      const [saved] = await tx
        .insert(erpPayrollRuns)
        .values({ companyId: c, status: "DRAFT", date: r.date, notes: r.reason, createdAt: new Date().toISOString() })
        .returning();
      await tx.insert(erpPayrollRunItems).values(checked.rows.map((x) => ({ ...x, runId: saved.id })));
      const actual = await run(db, c, { runId: saved.id });
      if (actual.status !== "DRAFT" || digest(actual.items) !== digest(items) || actual.total !== total)
        throw Error("Payroll changed");
      return saved.id;
    },
  };
});
export const payrollModules: RemainingBinding<unknown>[] = [lookup("payroll_run", erpAdmin, run), draft];
