import { pgTable, serial, integer, text, timestamp, jsonb, unique, index } from "drizzle-orm/pg-core";

export interface PendingBaleDetails {
  productionDate?: string;
  productId: number;
  productName: string;
  articleCode: string;
  weightKg: string;
  finalizedBy: number | null;
  workerName: string | null;
  productionPositionId: number | null;
  logoId: number | null;
  mixBatchId: number | null;
}

export const factoryPendingBales = pgTable(
  "factory_pending_bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    erpLocationId: integer("erp_location_id").notNull(),
    requestId: text("request_id").notNull(),
    requestIndex: integer("request_index").notNull(),
    details: jsonb("details").$type<PendingBaleDetails>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    finalReference: text("final_reference"),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  },
  (t) => ({
    requestUnique: unique("factory_pending_bales_request_uk").on(t.companyId, t.requestId, t.requestIndex),
    companyIndex: index("factory_pending_bales_company_idx").on(t.companyId, t.finalizedAt),
  })
);
export type FactoryPendingBale = typeof factoryPendingBales.$inferSelect;
