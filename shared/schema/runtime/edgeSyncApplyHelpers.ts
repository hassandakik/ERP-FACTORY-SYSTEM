// Extracted from ./edgeSyncApply.ts
import { sql } from "drizzle-orm";
import {
  uniqueIndex,
  bigint,
  bigserial,
  char,
  date,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { vouchers } from "../erp/vouchers";
import { stockItems } from "../inventory";
import { factoryPressingConfirmations } from "../factory/pressing-machine-tracking";
import { containerOffloads } from "../containers";

export const factoryEdgeAppliedVouchers = pgTable(
  "factory_edge_applied_vouchers",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localVoucherId: integer("local_voucher_id").notNull(),
    cloudVoucherId: integer("cloud_voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    businessDate: date("business_date").notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    unique().on(t.siteId, t.companyId, t.localVoucherId),
    unique().on(t.companyId, t.cloudVoucherId),
  ]
);

export const factoryEdgePressingOutbox = pgTable(
  "factory_edge_pressing_outbox",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localConfirmationId: integer("local_confirmation_id").notNull(),
    operationKind: text("operation_kind").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    unique().on(t.siteId, t.companyId, t.localConfirmationId),
    foreignKey({
      name: "factory_edge_pressing_source_fk",
      columns: [t.companyId, t.localConfirmationId],
      foreignColumns: [factoryPressingConfirmations.companyId, factoryPressingConfirmations.id],
    }).onDelete("restrict"),
  ]
);

export const factoryEdgeStockOutbox = pgTable(
  "factory_edge_stock_outbox",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localMovementId: bigint("local_movement_id", { mode: "number" }).notNull(),
    operationKind: text("operation_kind").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    unique().on(t.siteId, t.operationKind, t.localMovementId),
  ]
);

export const factoryEdgePosOutbox = pgTable(
  "factory_edge_pos_outbox",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localVoucherId: integer("local_voucher_id").notNull(),
    lanInvoiceNumber: text("lan_invoice_number"),
    operationKind: text("operation_kind").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    unique().on(t.siteId, t.lanInvoiceNumber),
    foreignKey({
      name: "factory_edge_pos_source_fk",
      columns: [t.localVoucherId],
      foreignColumns: [vouchers.id],
    }).onDelete("restrict"),
  ]
);

export const factoryEdgeReceivingOutbox = pgTable(
  "factory_edge_receiving_outbox",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localOffloadId: integer("local_offload_id").notNull(),
    operationKind: text("operation_kind").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    unique().on(t.siteId, t.localOffloadId),
    foreignKey({
      name: "factory_edge_receiving_source_fk",
      columns: [t.localOffloadId],
      foreignColumns: [containerOffloads.id],
    }).onDelete("restrict"),
  ]
);

// Cloud: which cloud stock item each LAN-created item became (plan batch 2,
// server/edge/phase9StockItemMap.mjs). The id CHECK, uniques and the
// immutability trigger are installed by the runtime DDL.
export const factoryEdgeStockItemMap = pgTable(
  "factory_edge_stock_item_map",
  {
    siteId: uuid("site_id").notNull(),
    lanItemId: integer("lan_item_id").notNull(),
    cloudItemId: integer("cloud_item_id")
      .notNull()
      .references(() => stockItems.id, { onDelete: "restrict" }),
    operationId: uuid("operation_id").notNull(),
    mappedAt: timestamp("mapped_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.lanItemId] }),
    unique().on(t.cloudItemId),
    unique().on(t.siteId, t.operationId),
  ]
);

export const factoryEdgePaymentOutbox = pgTable(
  "factory_edge_payment_outbox",
  {
    siteId: uuid("site_id").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    localVoucherId: integer("local_voucher_id").notNull(),
    operationKind: text("operation_kind").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    // Plan batch 4: edits and deletes name the same voucher, so only the create is one-per-voucher.
    uniqueIndex("factory_edge_payment_outbox_create_once")
      .on(t.siteId, t.localVoucherId)
      .where(sql`operation_kind = 'voucher.payment-receipt.v1'`),
    foreignKey({
      name: "factory_edge_payment_source_fk",
      columns: [t.localVoucherId],
      foreignColumns: [vouchers.id],
    }).onDelete("restrict"),
  ]
);

export const factoryEdgeStagedEvents = pgTable(
  "factory_edge_staged_events",
  {
    siteId: uuid("site_id").notNull(),
    stream: text("stream").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    operationKind: text("operation_kind").notNull(),
    localRef: integer("local_ref").notNull(),
    payload: jsonb("payload").notNull(),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    stagedAt: timestamp("staged_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.stream, t.sequence] }),
    unique().on(t.siteId, t.operationId),
    // No unique local_ref: follow-up records (an edit, a cancellation, a
    // delete) name the same LAN row as the record that created it.
  ]
);

export const factoryEdgeEventConflicts = pgTable(
  "factory_edge_event_conflicts",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    siteId: uuid("site_id").notNull(),
    stream: text("stream").notNull(),
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    operationId: uuid("operation_id").notNull(),
    companyId: integer("company_id").notNull(),
    operationKind: text("operation_kind").notNull(),
    code: text("code").notNull(),
    detail: jsonb("detail")
      .notNull()
      .default(sql`'{}'::jsonb`),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [unique().on(t.siteId, t.stream, t.sequence, t.code)]
);
