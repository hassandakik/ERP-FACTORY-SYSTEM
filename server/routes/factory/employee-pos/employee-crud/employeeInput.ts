/**
 * employeeCrudRoutes: FactoryEmployeeCrud endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../../lib/validateRequest";
// The handlers parse the id with parseInt and answer their own 400s for
// missing names, dates and empty updates, so those fields stay optional here.
const employeeParams = z.strictObject({ id: stringParam });
const text = z.string().nullable().optional();
/** Kept as String(monthlySalary): the forms send a string, scripts a number. */
const salary = z.union([z.number(), z.string()]);

export const createEmployeeInput = {
  query: emptyQuery,
  body: z.strictObject({
    firstName: text,
    lastName: text,
    code: text,
    department: text,
    phone: text,
    monthlySalary: salary.nullable().optional(),
    joinDate: text,
    active: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export const updateEmployeeInput = {
  params: employeeParams,
  query: emptyQuery,
  body: z.strictObject({
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    department: text,
    phone: text,
    monthlySalary: salary.optional(),
    active: z.boolean().optional(),
    code: z.unknown().optional(), // sent by client/src/pages/factory/employees/FactoryEmployees.tsx edit form; not used
    joinDate: z.unknown().optional(), // sent by client/src/pages/factory/employees/FactoryEmployees.tsx edit form; not used
  }),
} satisfies RequestSchemas;

export const deleteEmployeeInput = {
  params: employeeParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
