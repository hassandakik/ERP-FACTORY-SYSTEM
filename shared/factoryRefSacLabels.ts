import { z } from "zod";

export const MAX_REF_SAC_LABELS = 500;
export const refSacReference = z.string().regex(/^REFSAC-[1-9]\d{0,9}$/);
const companyId = z.number().int().positive().max(2147483647);
const common = {
  expectedCompanyId: companyId,
  includePrice: z.boolean(),
  layout: z.enum(["sticker", "a4"]),
};
export const refSacLabelRequest = z.discriminatedUnion("selection", [
  z.strictObject({
    ...common,
    selection: z.literal("selected"),
    references: z.array(refSacReference).min(1).max(MAX_REF_SAC_LABELS)
      .refine((refs) => new Set(refs).size === refs.length, "Duplicate label reference"),
  }),
  z.strictObject({ ...common, selection: z.literal("all") }),
]);

export type RefSacLabelRequest = z.infer<typeof refSacLabelRequest>;
export type RefSacLabelLayout = RefSacLabelRequest["layout"];
export type RefSacLabelSelection =
  | { selection: "selected"; references: string[] }
  | { selection: "all" };

const labelRow = z.strictObject({
  referenceNumber: refSacReference,
  masterReference: z.string().regex(/^MB-[1-9]\d{0,9}$/),
  companyName: z.string(),
  productName: z.string(),
  articleCode: z.string(),
  weightKg: z.string().regex(/^\d{1,12}(?:\.\d{1,3})?$/),
  price: z.strictObject({
    sellingPrice: z.string().regex(/^\d{1,18}(?:\.\d{1,2})?$/),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
  }).nullable(),
  barcodeSvg: z.string().min(1).max(50000).refine((svg) => svg.trimStart().startsWith("<svg") && svg.trimEnd().endsWith("</svg>"), "Invalid barcode artwork"),
});
export const refSacLabelResponse = z.strictObject({
  masterReference: z.string().regex(/^MB-[1-9]\d{0,9}$/),
  layout: z.enum(["sticker", "a4"]),
  includePrice: z.boolean(),
  labels: z.array(labelRow).min(1).max(MAX_REF_SAC_LABELS),
});
export type RefSacLabel = z.infer<typeof labelRow>;
export type RefSacLabelJob = z.infer<typeof refSacLabelResponse>;
