import { z } from "zod";
const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return !v.startsWith("0000") && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  });
const currency = z.string().regex(/^[A-Z]{3}$/);
const decimal = z
  .string()
  .max(40)
  .regex(/^-?\d+(\.\d{1,6})?$/);
export const manualValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("money"), amount: decimal, currency }).strict(),
  z.object({ kind: z.literal("quantity"), amount: decimal, unit: z.string().trim().min(1).max(50) }).strict(),
  z.object({ kind: z.literal("text"), text: z.string().max(2000) }).strict(),
  z.object({ kind: z.literal("date"), date: day }).strict(),
  z.object({ kind: z.literal("boolean"), flag: z.boolean() }).strict(),
]);
export const manualInputSelectionSchema = z
  .object({
    templateId: z.string().uuid(),
    entries: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({ key, kind: z.literal("money"), currency }).strict(),
          z.object({ key, kind: z.literal("quantity"), unit: z.string().trim().min(1).max(50) }).strict(),
          z.object({ key, kind: z.literal("text") }).strict(),
          z.object({ key, kind: z.literal("date") }).strict(),
          z.object({ key, kind: z.literal("boolean") }).strict(),
        ])
      )
      .min(1)
      .max(100)
      .refine((e) => new Set(e.map((v) => v.key)).size === e.length),
  })
  .strict();
export const appendManualInputSchema = z
  .object({
    templateId: z.string().uuid(),
    key,
    expectedRevision: z.number().int().min(0).max(2147483646),
    value: manualValueSchema,
    effectiveDate: day,
    expiresDate: day.optional(),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict()
  .refine((v) => !v.expiresDate || v.expiresDate > v.effectiveDate, "Expiry must follow effective date");
export type ManualInputSelection = z.output<typeof manualInputSelectionSchema>;
