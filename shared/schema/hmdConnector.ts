import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Sign-in state of the HMD AI connector (migration 0133). The connector package
 * writes it; a record key is the hash of a secret, never the secret itself.
 */
export const hmdConnectorSecurityRecords = pgTable(
  "hmd_connector_security_records",
  {
    namespace: text("namespace").notNull(),
    recordKey: text("record_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.namespace, t.recordKey] }),
    index("hmd_connector_security_records_updated_at_idx").on(t.updatedAt),
  ]
);

/** Who connected, what they read and who changed access. Rows are never updated or deleted. */
export const hmdConnectorSecurityAudit = pgTable(
  "hmd_connector_security_audit",
  {
    auditId: bigint("audit_id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    eventPayload: jsonb("event_payload").$type<Record<string, unknown>>().notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [index("hmd_connector_security_audit_recorded_at_idx").on(t.recordedAt)]
);

/** The one on/off switch of the connector, for every company and server. */
export const hmdConnectorSwitch = pgTable(
  "hmd_connector_switch",
  {
    id: smallint("id").primaryKey().default(1),
    enabled: boolean("enabled").notNull().default(true),
    changedBy: text("changed_by"),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("hmd_connector_switch_one_row_check", sql`${t.id} = 1`)]
);
