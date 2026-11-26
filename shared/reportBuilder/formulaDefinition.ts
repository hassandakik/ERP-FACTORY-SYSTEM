import { z } from "zod";
import { REPORT_ACCOUNT_KINDS } from "./dataSources";
import { FINANCIAL_METRICS } from "./financialAnalysis";

export const FORMULA_LIMITS = {
  formulas: 128,
  nodesPerFormula: 64,
  nodes: 4096,
  rangeReads: 250000,
  digits: 60,
} as const;
const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const number = z
  .string()
  .max(FORMULA_LIMITS.digits)
  .regex(/^-?\d+(\.\d+)?$/);
const id = z.number().int().min(1).max(2147483647);
const scale = z.number().int().min(0).max(12);
export const formulaUnitSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("scalar") }).strict(),
  z.object({ kind: z.literal("currency"), code: z.string().regex(/^[A-Z]{3}$/) }).strict(),
  z.object({ kind: z.literal("quantity"), label: z.string().trim().min(1).max(50) }).strict(),
]);
export type FormulaUnit = z.output<typeof formulaUnitSchema>;

const ref = { sheetKey: key, sectionKey: key };
const instruction = z.discriminatedUnion("op", [
  z.object({ key, op: z.literal("constant"), value: number, unit: formulaUnitSchema }).strict(),
  z.object({ key, op: z.literal("formula"), ...ref }).strict(),
  z
    .object({
      key,
      op: z.literal("financial"),
      ...ref,
      target: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("group"), groupKey: key }).strict(),
        z.object({ kind: z.literal("grand") }).strict(),
      ]),
      metric: z.enum(FINANCIAL_METRICS),
    })
    .strict(),
  z.object({ key, op: z.literal("count"), ...ref }).strict(),
  z.object({ key, op: z.literal("total"), ...ref, field: key }).strict(),
  z.object({ key, op: z.enum(["sum", "min", "max"]), ...ref, field: key }).strict(),
  z.object({ key, op: z.literal("average"), ...ref, field: key, scale }).strict(),
  z
    .object({
      key,
      op: z.literal("record"),
      ...ref,
      field: key,
      companyId: id,
      recordId: id,
      accountKind: z.enum(REPORT_ACCOUNT_KINDS).optional(),
    })
    .strict(),
  z.object({ key, op: z.enum(["add", "subtract", "multiply"]), left: key, right: key }).strict(),
  z.object({ key, op: z.literal("divide"), left: key, right: key, scale }).strict(),
  z.object({ key, op: z.enum(["abs", "negate"]), input: key }).strict(),
  z.object({ key, op: z.literal("round"), input: key, scale }).strict(),
  z
    .object({
      key,
      op: z.literal("if"),
      left: key,
      right: key,
      comparison: z.enum(["eq", "ne", "lt", "lte", "gt", "gte"]),
      whenTrue: key,
      whenFalse: key,
    })
    .strict(),
]);
export type FormulaInstruction = z.output<typeof instruction>;

export const reportFormulaSchema = z
  .object({
    unit: formulaUnitSchema,
    instructions: z.array(instruction).min(1).max(FORMULA_LIMITS.nodesPerFormula),
    result: key,
  })
  .strict()
  .superRefine((formula, ctx) => {
    const seen = new Set<string>();
    for (const node of formula.instructions) {
      const inputs =
        node.op === "if"
          ? [node.left, node.right, node.whenTrue, node.whenFalse]
          : "left" in node
            ? [node.left, node.right]
            : "input" in node
              ? [node.input]
              : [];
      if (seen.has(node.key) || inputs.some((input) => !seen.has(input))) {
        ctx.addIssue({
          code: "custom",
          message: "Formula instructions must use unique keys and previously defined inputs",
        });
      }
      seen.add(node.key);
    }
    if (!seen.has(formula.result)) ctx.addIssue({ code: "custom", message: "Formula result is missing" });
  });
export type ReportFormula = z.output<typeof reportFormulaSchema>;
export const formulaReferenceKey = (sheetKey: string, sectionKey: string) => JSON.stringify([sheetKey, sectionKey]);
