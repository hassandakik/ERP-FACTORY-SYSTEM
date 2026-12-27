import type { SQL } from "drizzle-orm";
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

// The handlers parse ids with parseInt and amounts with parseMoneyInput and
// answer their own 400s for missing fields, so those stay optional here.
const numeric = z.union([z.number(), z.string()]);
const text = z.string().nullable().optional();
const advanceParams = z.strictObject({ id: stringParam });

export const createEmployeeAdvanceInput = {
  query: emptyQuery,
  body: z.strictObject({
    employeeId: numeric.nullable().optional(),
    advanceDate: text,
    amount: numeric.nullable().optional(),
    cashAccountId: numeric.nullable().optional(),
    notes: text,
  }),
} satisfies RequestSchemas;

export const repayEmployeeAdvanceInput = {
  params: advanceParams,
  query: emptyQuery,
  body: z.strictObject({
    repaymentDate: text,
    amount: numeric.nullable().optional(),
    cashAccountId: numeric.nullable().optional(),
    notes: text,
  }),
} satisfies RequestSchemas;

export const deleteEmployeeAdvanceInput = {
  params: advanceParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

/** A posted id, or null when none was chosen. */
export function optionalId(value: unknown): number | null {
  const id = parseInt(String(value ?? ""));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function employeeAdvanceList(companyId: number, empFilter: SQL, paidFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        SELECT ea.*, e.first_name, e.last_name, e.code as employee_code,
               la.name as cash_account_name
        FROM employee_advances ea
        LEFT JOIN employees e ON e.id = ea.employee_id
        LEFT JOIN ledger_accounts la ON la.id = ea.cash_account_id
        WHERE ea.company_id = ${companyId}
          ${empFilter}
          ${paidFilter}
        ORDER BY ea.advance_date DESC, ea.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_advances ea WHERE ea.company_id = ${companyId} ${empFilter} ${paidFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}

export function advanceRepaymentList(companyId: number, advFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        SELECT r.*, e.first_name, e.last_name, ea.amount as advance_amount, ea.advance_date
        FROM employee_advance_repayments r
        LEFT JOIN employees e ON e.id = r.employee_id
        LEFT JOIN employee_advances ea ON ea.id = r.advance_id
        WHERE r.company_id = ${companyId}
          ${advFilter}
        ORDER BY r.repayment_date DESC, r.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_advance_repayments r WHERE r.company_id = ${companyId} ${advFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}

export function employeeBonusList(companyId: number, empFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        -- Preserve legacy snake_case fields while supplying the camelCase contract
        -- used by Payroll & Benefits > Employees > Bonuses. Read-only; no ledger writes.
        SELECT eb.*, eb.employee_id AS "employeeId",
               eb.bonus_date::text AS "bonusDate",
               e.first_name AS "firstName", e.last_name AS "lastName",
               e.code AS "employeeCode"
        FROM employee_bonuses eb
        LEFT JOIN employees e ON e.id = eb.employee_id AND e.company_id = eb.company_id
        WHERE eb.company_id = ${companyId}
          ${empFilter}
        ORDER BY eb.bonus_date DESC, eb.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_bonuses eb WHERE eb.company_id = ${companyId} ${empFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}
