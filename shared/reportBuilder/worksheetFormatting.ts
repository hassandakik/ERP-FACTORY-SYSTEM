import { z } from "zod";

const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const row = z.number().int().min(1).max(50000);
const col = z.number().int().min(1).max(512);
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((v) => v.toUpperCase());

export const stylePatchSchema = z
  .object({
    fill: color.optional(),
    fontColor: color.optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    fontSize: z.number().min(6).max(72).optional(),
    horizontal: z.enum(["left", "center", "right"]).optional(),
    vertical: z.enum(["top", "center", "bottom"]).optional(),
    wrapText: z.boolean().optional(),
    border: z
      .object({ color, weight: z.enum(["thin", "medium", "double"]) })
      .strict()
      .optional(),
    numberFormat: z
      .enum(["general", "integer", "decimal", "decimal2", "decimal3", "percent2", "date", "text"])
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Empty style patch");
export type StylePatch = z.output<typeof stylePatchSchema>;

const sample = z
  .object({
    sectionKey: key,
    sourceColumn: col,
    // Optional explicit mapping of each output column to an original style column.
    sourceColumns: z.array(col).min(1).max(256).optional(),
    // Original vertical/irregular merges may be reviewed and flattened; output
    // geometry always comes from the planned section, never the source merge.
    flattenSourceMerges: z.boolean().optional(),
    labelRow: row.optional(),
    headerRow: row.optional(),
    detailRows: z.array(row).min(1).max(16).optional(),
    emptyRow: row.optional(),
    footerRow: row.optional(),
    allowDefaultStyle: z.boolean().default(false),
  })
  .strict();
const override = z
  .object({
    sectionKey: key,
    role: z.enum(["label", "header", "detail", "empty", "footer", "all"]),
    field: key.optional(),
    style: stylePatchSchema,
  })
  .strict();
const condition = z.discriminatedUnion("operator", [
  z
    .object({ operator: z.enum(["eq", "ne"]), value: z.union([z.string().max(500), z.number().int(), z.boolean()]) })
    .strict(),
  z
    .object({
      operator: z.enum(["gt", "gte", "lt", "lte"]),
      value: z
        .string()
        .regex(/^-?\d+(\.\d+)?$/)
        .max(60),
    })
    .strict(),
  z.object({ operator: z.enum(["blank", "notBlank"]) }).strict(),
]);
const rule = z
  .object({
    key,
    sectionKey: key,
    field: key.optional(),
    conditionField: key,
    condition,
    style: stylePatchSchema,
  })
  .strict();
export const worksheetFormattingSchema = z
  .object({
    imported: z
      .object({
        sourceSheet: z.string().min(1).max(31),
        reviewedOmissions: z.literal(true),
        preserveSheetSettings: z.boolean().default(true),
        samples: z.array(sample).min(1).max(128),
      })
      .strict()
      .optional(),
    overrides: z.array(override).max(128).default([]),
    rules: z.array(rule).max(128).default([]),
    columnWidths: z
      .array(z.object({ column: col, width: z.number().min(1).max(255) }).strict())
      .max(512)
      .default([]),
    rowHeights: z
      .array(z.object({ row, height: z.number().min(1).max(409) }).strict())
      .max(512)
      .default([]),
  })
  .strict()
  .superRefine((v, ctx) => {
    const unique = (items: readonly (string | number)[]) => new Set(items).size === items.length;
    if (
      !unique(v.rules.map((r) => r.key)) ||
      !unique(v.columnWidths.map((r) => r.column)) ||
      !unique(v.rowHeights.map((r) => r.row)) ||
      (v.imported && !unique(v.imported.samples.map((s) => s.sectionKey)))
    ) {
      ctx.addIssue({ code: "custom", message: "Duplicate formatting keys" });
    }
  });
export type WorksheetFormatting = z.output<typeof worksheetFormattingSchema>;
export type ImportedStyleSample = z.output<typeof sample>;
export type FormattingRule = z.output<typeof rule>;
