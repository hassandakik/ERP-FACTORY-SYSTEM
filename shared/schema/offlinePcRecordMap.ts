import { sql } from "drizzle-orm";
import { char, check, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { companies } from "./common";

/**
 * Full offline mode (Phase C1), migration 0013_offline_pc_record_map: which
 * cloud customer, ledger account or (Phase C3, migration 0014) supplier each
 * record a PC created offline became, per PC (server/edge/phase9PcRecordMap.mjs).
 * Phase E (migration 0015): any table's row, as record type 'row:<table>'.
 * Rows are never changed or removed.
 */
export const factoryEdgePcRecordMap = pgTable(
  "factory_edge_pc_record_map",
  {
    siteId: uuid("site_id").notNull(),
    recordType: text("record_type").notNull(),
    localId: integer("local_id").notNull(),
    cloudId: integer("cloud_id").notNull(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    operationId: uuid("operation_id").notNull(),
    mappedAt: timestamp("mapped_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    primaryKey({ name: "factory_edge_pc_record_map_pkey", columns: [table.siteId, table.recordType, table.localId] }),
    check(
      "factory_edge_pc_record_map_type_check",
      sql`${table.recordType} IN ('customer', 'ledger_account', 'supplier') OR ${table.recordType} ~ '^row:[a-z][a-z0-9_]{0,62}$'`
    ),
    check("factory_edge_pc_record_map_local_id_check", sql`${table.localId} >= 1000000000`),
    check("factory_edge_pc_record_map_cloud_id_check", sql`${table.cloudId} > 0 AND ${table.cloudId} < 1000000000`),
  ]
);

export type FactoryEdgePcRecordMapping = typeof factoryEdgePcRecordMap.$inferSelect;

/**
 * Full offline mode (Phase E), migration 0015: each row a factory request's
 * replay wrote for a PC, as the replay left it (SHA-256 of
 * server/offline/factoryReplay/factoryRowCanonical.ts). A later request from
 * that PC changing the row is held only when the row differs from this.
 */
export const factoryEdgePcRowDigests = pgTable(
  "factory_edge_pc_row_digests",
  {
    siteId: uuid("site_id").notNull(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    tableName: text("table_name").notNull(),
    rowKey: text("row_key").notNull(),
    sha256: char("sha256", { length: 64 }).notNull(),
    operationId: uuid("operation_id").notNull(),
    writtenAt: timestamp("written_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    primaryKey({ name: "factory_edge_pc_row_digests_pkey", columns: [table.siteId, table.tableName, table.rowKey] }),
    check("factory_edge_pc_row_digests_table_check", sql`${table.tableName} ~ '^[a-z][a-z0-9_]{0,62}$'`),
    check("factory_edge_pc_row_digests_sha_check", sql`${table.sha256} ~ '^[0-9a-f]{64}$'`),
  ]
);
