import { z } from "zod";
import { statementConfigSchema, statementBindingKeys } from "./statementConfig";
import { manualInputSelectionSchema } from "./manualInputs";
import {
  REPORT_SOURCE_IDS,
  REPORT_ACCOUNT_KINDS,
  REPORT_SOURCE_LIMITS,
  accountSelectionSchema,
  reportSourceRequestSchema,
} from "./dataSources";
import { reportSnapshotRequestSchema } from "./snapshot";
import { worksheetFormattingSchema } from "./worksheetFormatting";
import { reportFormulaSchema } from "./formulaDefinition";
import { formulaGraphIssues } from "./formulaGraph";
import { financialConfigSchema } from "./financialAnalysis";
import { operationalConfigSchema, isLogisticsSource, operationalBindingKeys } from "./operationalConfig";
import { fxClosingConfigSchema } from "./fxConfig";
import { hasC0Control } from "./textSafety";

export const TEMPLATE_DEFINITION_VERSION = 1;
export const TEMPLATE_LIMITS = { sheets: 32, sections: 128, bindings: 64, bytes: 1024 * 1024, versions: 1000 } as const;
export const templateKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const id = z.number().int().min(1).max(2147483647);
const calendar = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + "T00:00:00.000Z");
    return (
      !value.startsWith("0000") && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    );
  });
const period = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("current") }).strict(),
  z.object({ mode: z.literal("report-date"), from: calendar.optional() }).strict(),
  z.object({ mode: z.literal("month-to-date") }).strict(),
  z.object({ mode: z.literal("year-to-date") }).strict(),
  z.object({ mode: z.literal("fixed"), asOf: calendar, from: calendar.optional() }).strict(),
]);
const binding = z
  .object({
    key: templateKey,
    source: z.enum(REPORT_SOURCE_IDS),
    companyIds: z.array(id).min(1).max(REPORT_SOURCE_LIMITS.companies),
    recordIds: z.array(id).min(1).max(REPORT_SOURCE_LIMITS.ids).optional(),
    companyRecords: z
      .array(z.object({ companyId: id, recordIds: z.array(id).min(1).max(REPORT_SOURCE_LIMITS.ids) }).strict())
      .min(1)
      .max(REPORT_SOURCE_LIMITS.companies)
      .optional(),
    accountKind: z.enum(REPORT_ACCOUNT_KINDS).optional(),
    accountSelections: accountSelectionSchema.optional(),
    fxClosing: fxClosingConfigSchema.optional(),
    manualInputs: manualInputSelectionSchema.optional(),
    period,
    maxRows: z.number().int().min(1).max(REPORT_SOURCE_LIMITS.rows).default(REPORT_SOURCE_LIMITS.rows),
  })
  .strict();

const anchor = z
  .object({ row: z.number().int().min(1).max(1048576), column: z.number().int().min(1).max(16384) })
  .strict();
const placement = z
  .object({
    relativeTo: templateKey,
    direction: z.enum(["below", "right"]),
    gap: z.number().int().min(0).max(100).default(1),
  })
  .strict();
const scalar = z.union([
  z.string().max(500),
  z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  z.boolean(),
  z.null(),
]);
const filter = z.object({ field: templateKey, equals: scalar }).strict();
const total = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("count"), targetField: templateKey }).strict(),
  z
    .object({
      operation: z.literal("sum"),
      targetField: templateKey,
      unit: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("quantity"), label: z.string().trim().min(1).max(50) }).strict(),
        z
          .object({ kind: z.literal("currency"), code: z.string().regex(/^[A-Z]{3}$/), currencyField: templateKey })
          .strict(),
      ]),
    })
    .strict(),
]);
const section = z.discriminatedUnion("kind", [
  z
    .object({
      key: templateKey,
      kind: z.literal("label"),
      anchor,
      placement: placement.optional(),
      text: z.string().max(500),
      span: z.number().int().min(1).max(256).default(1),
    })
    .strict(),
  z
    .object({
      key: templateKey,
      kind: z.literal("table"),
      anchor,
      placement: placement.optional(),
      bindingKey: templateKey,
      columns: z
        .array(z.object({ field: templateKey, header: z.string().trim().min(1).max(200) }).strict())
        .min(1)
        .max(256),
      allowEmpty: z.boolean().default(true),
      operational: operationalConfigSchema.optional(),
      statement: statementConfigSchema.optional(),
      filters: z.array(filter).max(20).default([]),
      totals: z.array(total).max(32).default([]),
      footerLabel: z.string().trim().min(1).max(200).default("Total"),
      emptyLabel: z.string().trim().min(1).max(200).default("No records"),
    })
    .strict(),
  z
    .object({
      key: templateKey,
      kind: z.literal("financial"),
      anchor,
      placement: placement.optional(),
      financial: financialConfigSchema,
    })
    .strict(),
  z
    .object({
      key: templateKey,
      kind: z.literal("formula"),
      anchor,
      placement: placement.optional(),
      formula: reportFormulaSchema,
    })
    .strict(),
  z
    .object({
      key: templateKey,
      kind: z.literal("pending"),
      anchor,
      placement: placement.optional(),
      label: z.string().trim().min(1).max(200),
    })
    .strict(),
]);

const worksheet = z
  .object({
    key: templateKey,
    name: z
      .string()
      .trim()
      .min(1)
      .max(31)
      .refine(
        (value) =>
          !/[\\/:?*[\]]/.test(value) &&
          !hasC0Control(value) &&
          !value.startsWith("'") &&
          !value.endsWith("'") &&
          value.toLowerCase() !== "history",
        "Invalid Excel sheet name"
      ),
    sections: z.array(section).max(TEMPLATE_LIMITS.sections),
    formatting: worksheetFormattingSchema.optional(),
  })
  .strict();

function duplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

export const templateDefinitionSchema = z
  .object({
    version: z.literal(TEMPLATE_DEFINITION_VERSION),
    origin: z.enum(["blank", "imported"]),
    worksheets: z.array(worksheet).max(TEMPLATE_LIMITS.sheets),
    bindings: z.array(binding).max(TEMPLATE_LIMITS.bindings),
    // Imported workbooks may remain drafts until Phase 7 completes compatibility checks.
    importReview: z.enum(["not-required", "pending", "reviewed"]),
  })
  .strict()
  .superRefine((value, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if ((value.origin === "blank") !== (value.importReview === "not-required")) issue("Invalid import review state");
    if (duplicates(value.worksheets.map((s) => s.key)) || duplicates(value.worksheets.map((s) => s.name.toLowerCase())))
      issue("Duplicate worksheet");
    if (duplicates(value.bindings.map((b) => b.key))) issue("Duplicate binding");
    if (value.worksheets.reduce((n, s) => n + s.sections.length, 0) > TEMPLATE_LIMITS.sections)
      issue("Too many sections");
    const keys = new Set(value.bindings.map((b) => b.key));
    for (const sheet of value.worksheets) {
      if (duplicates(sheet.sections.map((s) => s.key))) issue("Duplicate section");
      if (duplicates(sheet.sections.filter((s) => !s.placement).map((s) => s.anchor.row + ":" + s.anchor.column)))
        issue("Duplicate fixed section anchor");
      const byKey = new Map(sheet.sections.map((s) => [s.key, s]));
      const formatting = sheet.formatting;
      if (formatting) {
        if (value.origin === "blank" && formatting.imported) issue("Native template cannot reference imported styles");
        for (const sample of formatting.imported?.samples ?? []) {
          if (!byKey.has(sample.sectionKey)) issue("Unknown style sample section");
        }
        for (const entry of [...formatting.overrides, ...formatting.rules]) {
          const section = byKey.get(entry.sectionKey);
          if (!section || section.kind === "pending") {
            issue("Unknown formatting section");
            continue;
          }
          const columns =
            section.kind === "table" ? section.columns : section.kind === "financial" ? section.financial.columns : [];
          if (entry.field && !columns.some((c) => c.field === entry.field)) issue("Unknown formatting field");
          if ("conditionField" in entry && !columns.some((c) => c.field === entry.conditionField))
            issue("Unknown condition field");
        }
      }
      for (const section of sheet.sections) {
        const seen = new Set([section.key]);
        let target = section.placement?.relativeTo;
        while (target) {
          const parent = byKey.get(target);
          if (!parent || seen.has(target)) {
            issue("Missing or cyclic section dependency");
            break;
          }
          seen.add(target);
          target = parent.placement?.relativeTo;
        }
      }
      for (const s of sheet.sections) {
        if (s.kind === "financial") {
          if (
            s.financial.groups.some(
              (g) => value.bindings.find((b) => b.key === g.bindingKey)?.source !== "account-balances"
            )
          )
            issue("Financial analysis requires account balance bindings");
          const elimination = s.financial.elimination;
          if (
            elimination &&
            value.bindings.find((b) => b.key === elimination.bindingKey)?.source !== "intercompany-links"
          )
            issue("Elimination requires explicit intercompany link binding");
        }
        if (s.kind === "table") {
          if (!keys.has(s.bindingKey) || duplicates(s.columns.map((c) => c.field)))
            issue("Invalid table binding or duplicate field");
          if (s.statement) {
            const config = s.statement;
            const base = value.bindings.find((b) => b.key === s.bindingKey);
            if (
              base?.source !== "account-statement" ||
              s.operational ||
              duplicates([s.bindingKey, ...statementBindingKeys(config)])
            )
              issue("Invalid statement enrichment binding");
            for (const [key, source] of [
              [config.containerBindingKey, "erp-containers"],
              [config.dueDateBindingKey, "transporter-due-dates"],
            ] as const) {
              if (!key) continue;
              const binding = value.bindings.find((b) => b.key === key);
              if (
                !binding ||
                binding.source !== source ||
                binding.companyIds.length !== 1 ||
                binding.companyIds[0] !== base?.companyIds[0]
              )
                issue("Statement enrichment requires matching company scope");
            }
            if (
              !s.columns.some((c) => c.field === "mappingBasis") ||
              (s.columns.some((c) => c.field === "dueDate") && !s.columns.some((c) => c.field === "dueDateBasis"))
            )
              issue("Statement enrichment requires visible provenance");
          }
          if (s.operational) {
            const config = s.operational;
            const keys = [s.bindingKey, ...operationalBindingKeys(config)];
            if (duplicates(keys)) issue("Duplicate operational binding");
            if (
              [s.bindingKey, ...config.additionalBindingKeys].some(
                (key) => !isLogisticsSource(value.bindings.find((b) => b.key === key)?.source ?? "")
              )
            )
              issue("Operational table requires logistics sources");
            if (duplicates(config.deadlineOverrides.map((entry) => entry.transporter.trim().toUpperCase())))
              issue("Duplicate deadline override");
            if (s.columns.some((c) => c.field === "storedAmount") && !s.columns.some((c) => c.field === "amountBasis"))
              issue("Stored container amounts require visible source basis");
            if (config.mode === "duties") {
              const cohorts = [s.bindingKey, ...config.additionalBindingKeys].map((key) =>
                value.bindings.find((b) => b.key === key)
              );
              if (cohorts.some((b) => !b || b.recordIds || b.companyRecords))
                issue("Duty allocation requires complete unfiltered source cohorts");
              if (
                value.bindings.find((b) => b.key === config.balanceBindingKey)?.source !== "account-balances" ||
                duplicates(config.agents.map((a) => String(a.companyId))) ||
                !s.columns.some((c) => c.field === "allocationBasis")
              )
                issue("Duty estimates require explicit balance mappings and visible allocation basis");
            }
          }
          const fields = new Set(s.columns.map((c) => c.field));
          if (duplicates(s.filters.map((f) => f.field))) issue("Duplicate table filter");
          if (duplicates(s.totals.map((t) => t.targetField)) || s.totals.some((t) => !fields.has(t.targetField)))
            issue("Invalid total target");
          if (s.totals.length && s.totals.some((t) => t.targetField === s.columns[0].field))
            issue("First column is reserved for the footer label");
        }
      }
    }
    for (const message of formulaGraphIssues(value.worksheets)) issue(message);
    // Validate source contracts independently of the future run date.
    for (const b of value.bindings) {
      const date = b.period.mode === "report-date" && b.period.from ? b.period.from : "2099-12-31";
      if (!reportSourceRequestSchema.safeParse(resolveTemplateBinding(b, date)).success)
        issue("Invalid source binding");
    }
  });
export type TemplateDefinition = z.output<typeof templateDefinitionSchema>;
export type TemplateBinding = z.output<typeof binding>;
export type TemplateSection = z.output<typeof section>;
export type TemplateWorksheet = z.output<typeof worksheet>;
export type TemplateTable = Extract<TemplateSection, { kind: "table" }>;
export type TemplateFinancial = Extract<TemplateSection, { kind: "financial" }>;

export function resolveTemplateBinding(binding: TemplateBinding, reportingDate: string) {
  const { key: _key, period, ...selection } = binding;
  if (period.mode === "current") return selection;
  if (period.mode === "fixed") return { ...selection, asOf: period.asOf, from: period.from };
  const from =
    period.mode === "month-to-date"
      ? reportingDate.slice(0, 7) + "-01"
      : period.mode === "year-to-date"
        ? reportingDate.slice(0, 4) + "-01-01"
        : period.from;
  return { ...selection, asOf: reportingDate, from };
}

/** Compile saved, relative period rules into a validated Phase 5 request. */
export function compileTemplateSnapshot(definition: TemplateDefinition, reportingDate: string, timezone: string) {
  const value = templateDefinitionSchema.parse(definition);
  // Static-only layouts have no source read; the renderer must handle this explicitly.
  if (!value.bindings.length) return null;
  return reportSnapshotRequestSchema.parse({
    reportingDate,
    timezone,
    datasets: value.bindings.map((b) => ({ key: b.key, request: resolveTemplateBinding(b, reportingDate) })),
  });
}

export function blankTemplateDefinition(): TemplateDefinition {
  return { version: 1, origin: "blank", importReview: "not-required", worksheets: [], bindings: [] };
}
