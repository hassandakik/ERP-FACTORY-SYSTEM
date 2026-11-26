import { z } from "zod";
import type { ReportSourceColumn } from "./dataSources";
const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const id = z.number().int().min(1).max(2147483647);
export const statementConfigSchema = z
  .object({
    containerBindingKey: key.optional(),
    dueDateBindingKey: key.optional(),
    paymentTermsDays: z.number().int().min(0).max(365).optional(),
    // These are reviewed report-only mappings, not inferred from free-text narration.
    mappings: z
      .array(
        z
          .object({
            entryId: id,
            containerId: id.optional(),
            classification: z.enum([
              "transport-charge",
              "extra-charge",
              "commission",
              "project-payment",
              "payment",
              "other",
            ]),
          })
          .strict()
      )
      .max(1000)
      .default([]),
    requireClassification: z.boolean().default(false),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      new Set(v.mappings.map((m) => m.entryId)).size !== v.mappings.length ||
      (v.mappings.some((m) => m.containerId !== undefined) && !v.containerBindingKey) ||
      (v.paymentTermsDays !== undefined && !v.containerBindingKey)
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid or duplicate statement mapping" });
    }
  });
export type StatementConfig = z.output<typeof statementConfigSchema>;
export const statementBindingKeys = (config: StatementConfig): string[] =>
  [config.containerBindingKey, config.dueDateBindingKey].filter((key): key is string => key !== undefined);
export const STATEMENT_DERIVED_COLUMNS: ReportSourceColumn[] = [
  { key: "containerId", type: "integer", nullable: true },
  ...["containerNumber", "numberPlate", "classification", "dueDateBasis", "mappingBasis"].map((key) => ({
    key,
    type: "text" as const,
    nullable: true,
  })),
  ...["offloadDate", "dueDate"].map((key) => ({ key, type: "date" as const, nullable: true })),
];
