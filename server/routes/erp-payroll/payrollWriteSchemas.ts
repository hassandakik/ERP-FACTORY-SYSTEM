/**
 * Input schemas for the ERP payroll write routes (./*.ts).
 *
 * The handlers keep their own presence and amount checks (and their messages),
 * so fields they check for are optional here. Money and id fields are parsed
 * by the handlers (parseMoneyInput / Number / parseInt), so both numbers and
 * strings are accepted, as callers send either.
 */
import { z } from "zod";
import { emptyBody, emptyQuery, idParams, stringParam, type RequestSchemas } from "../../lib/validateRequest";

const numberOrString = z.union([z.number(), z.string()]);
const money = numberOrString.nullable().optional();
const id = numberOrString.nullable().optional();
const paymentFx = { currency: z.enum(["USD", "ZMW"]).optional(), exchangeRate: money };
const notes = z.string().nullable().optional();
const date = z.string().nullable().optional();

/**
 * Added by client/src/lib/accountingRequestIdentity.ts; claimed by
 * operationalVoucherRequestBoundary and read by erpRequestSourceId.
 */
const clientRequestId = z.string().optional();

// Run handlers parse the id with parseInt and answer 404 for no match.
const runIdParams = z.strictObject({ id: stringParam });

export const autoCalculateBonusesInput = {
  query: emptyQuery,
  body: z.strictObject({
    startDate: date,
    endDate: date,
    pctLocationId: id,
    pctSourceCompanyId: id,
  }),
} satisfies RequestSchemas;

export const singleEmployeeAdjustmentInput = {
  query: emptyQuery,
  body: z.strictObject({ employeeId: id, amount: money, date, notes, clientRequestId }),
} satisfies RequestSchemas;

export const withdrawEmployeeInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...paymentFx,
    employeeId: id,
    amount: money,
    paymentAccountType: z.string().nullable().optional(),
    paymentAccountId: id,
    // Older callers sent only a bank account id.
    bankAccountId: id,
    date,
    notes,
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const payWorkerInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...paymentFx,
    employeeId: id,
    amount: money,
    bankAccountId: id,
    date,
    notes,
    clientRequestId,
  }),
} satisfies RequestSchemas;

const employeeAmountRows = z
  .array(z.strictObject({ employeeId: id, amount: money }))
  .nullable()
  .optional();

export const bulkBonusInput = {
  query: emptyQuery,
  body: z.strictObject({ bonuses: employeeAmountRows, date, notes, clientRequestId }),
} satisfies RequestSchemas;

export const bulkDepositInput = {
  query: emptyQuery,
  body: z.strictObject({ deposits: employeeAmountRows, date, notes, clientRequestId }),
} satisfies RequestSchemas;

export const bulkWithdrawInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...paymentFx,
    withdrawals: employeeAmountRows,
    date,
    notes,
    paymentAccountType: z.string().nullable().optional(),
    paymentAccountId: id,
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const bulkPayWorkersInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...paymentFx,
    payments: z
      .array(
        z.strictObject({
          // Required: a line without it would pay nobody (Number(undefined) is NaN).
          employeeId: numberOrString,
          amount: money,
          useNativeSalary: z.boolean().optional(),
        })
      )
      .nullable()
      .optional(),
    paymentAccountType: z.string().nullable().optional(),
    paymentAccountId: id,
    // Older callers sent only a bank account id.
    bankAccountId: id,
    date,
    notes,
    clientRequestId,
  }),
} satisfies RequestSchemas;

const payrollRunItem = z.strictObject({
  employeeId: z.number(),
  employeeName: z.string(),
  groupName: z.string().nullable().optional(),
  baseSalary: money,
  deduction: money,
  payrollDeduction: money,
  netPay: money,
});

export const createPayrollRunInput = {
  query: emptyQuery,
  body: z.strictObject({ date, notes, items: z.array(payrollRunItem).nullable().optional() }),
} satisfies RequestSchemas;

export const updatePayrollRunInput = {
  params: runIdParams,
  query: emptyQuery,
  body: z.strictObject({
    ...paymentFx,
    advanceReview: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    action: z.string().nullable().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    correctionItems: z
      .array(
        z.strictObject({
          employeeId: z.number().int().positive(),
          baseSalary: numberOrString,
          payrollDeduction: numberOrString.optional(),
          advanceDeduction: numberOrString.optional(),
          advanceAllocations: z
            .array(z.strictObject({ salaryAdvanceId: z.number().int().positive(), amount: numberOrString }))
            .max(50)
            .optional(),
        })
      )
      .optional(),
    items: z.array(payrollRunItem).nullable().optional(),
    paymentAccountId: id,
    date,
    notes,
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const payrollRunActionInput = {
  params: runIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

/** Reviewed source of legacy salary-advance deductions (evidence only). */
export const resolveAdvanceDeductionReviewInput = {
  params: z.strictObject({}),
  query: emptyQuery,
  body: z.strictObject({
    reason: z.string().trim().min(1).max(1000),
    decisions: z
      .array(
        z.union([
          z.strictObject({
            deductionId: z.number().int().positive(),
            kind: z.enum(["payroll", "manual"]),
            runItemId: z.number().int().positive().nullable().optional(),
          }),
          z.strictObject({
            kind: z.literal("missing"),
            runItemId: z.number().int().positive(),
            salaryAdvanceId: z.number().int().positive(),
            amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
          }),
        ])
      )
      .min(1)
      .max(500),
  }),
} satisfies RequestSchemas;

/** Move one deduction to the advance it actually repaid (dated pair). */
export const reassignAdvanceDeductionInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    targetAdvanceId: z.number().int().positive(),
    reason: z.string().trim().min(1).max(1000),
  }),
} satisfies RequestSchemas;
