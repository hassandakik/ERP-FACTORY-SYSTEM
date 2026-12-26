import { decimal, index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { factoryContainers, factorySuppliers } from "./suppliers-containers";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";

// ─── Factory Mix Batch Sources ────────────────────────────────────────────────
export const factoryMixBatchSources = pgTable(
  "factory_mix_batch_sources",
  {
    id: serial("id").primaryKey(),
    mixBatchId: integer("mix_batch_id").notNull(),
    containerId: integer("container_id").references(() => factoryContainers.id, { onDelete: "restrict" }),
    supplierId: integer("supplier_id").references(() => factorySuppliers.id, { onDelete: "restrict" }),
    sourceBatchId: integer("source_batch_id"),
    sourceType: text("source_type").default("SUPPLIER"),
    sourceId: integer("source_id"),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
    quantityKg: decimal("quantity_kg", { precision: 15, scale: 3 }).default("0"),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).notNull(),
    totalCost: decimal("total_cost", { precision: 20, scale: 7 }).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    /** Explicit inventory ownership: which supplier's raw-material kg were consumed.
     *  NULL for BATCH sources (upstream batch already deducted quantities).
     *  NULL when no supplier can be resolved (reported as INVENTORY_SUPPLIER_UNRESOLVED). */
    inventorySupplierId: integer("inventory_supplier_id").references(() => factorySuppliers.id, {
      onDelete: "restrict",
    }),
  },
  (t) => [index("factory_mix_batch_sources_batch_idx").on(t.mixBatchId)]
);

export const insertFactoryMixBatchSourceSchema = createInsertSchema(factoryMixBatchSources)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    mixBatchId: z.number().min(1, "Mix batch is required"),
    containerId: z.number().optional().nullable(),
    supplierId: z.number().optional().nullable(),
    sourceBatchId: z.number().optional().nullable(),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
  });

export type InsertFactoryMixBatchSource = z.infer<typeof insertFactoryMixBatchSourceSchema>;
export type FactoryMixBatchSource = typeof factoryMixBatchSources.$inferSelect;
