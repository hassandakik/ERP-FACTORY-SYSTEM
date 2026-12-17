import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { companies, locations } from "./common";
import { retailProductVariants } from "./retail";
import { retailPosSales } from "./retailPos";
import { users } from "./users";

/**
 * Online retail reservations (migrations 0086-0090). The migrations own these
 * tables; these declarations state exactly what they create so typed queries
 * and drizzle-kit can see them. A hold never changes inventory, cost or
 * vouchers. Every table is company-scoped by row-level security.
 */
export const retailOnlineOrders = pgTable(
  "retail_online_orders",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    id: uuid("id").notNull().defaultRandom(),
    requestId: uuid("request_id").notNull(),
    requestHash: text("request_hash").notNull(),
    customerName: text("customer_name").notNull(),
    phone: text("phone").notNull(),
    area: text("area").notNull(),
    fulfillment: text("fulfillment").notNull(),
    address: text("address"),
    notes: text("notes"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`(statement_timestamp() + interval '24 hours')`),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: varchar("decided_by").references(() => users.id),
  },
  (table) => [
    primaryKey({ name: "retail_online_orders_pkey", columns: [table.companyId, table.id] }),
    unique("retail_online_orders_company_id_request_id_key").on(table.companyId, table.requestId),
    index("retail_online_expiry")
      .on(table.expiresAt)
      .where(sql`status = 'pending'`),
    index("retail_online_phone")
      .on(table.companyId, table.phone)
      .where(sql`status = 'pending'`),
    index("retail_online_order_staff_inbox").on(table.companyId, table.createdAt.desc(), table.id.desc()),
    check("retail_online_orders_fulfillment_check", sql`fulfillment IN ('delivery','pickup')`),
    check(
      "retail_online_orders_status_check",
      sql`status IN ('pending','approved','rejected','cancelled','expired','completed')`
    ),
    check("retail_online_orders_check", sql`expires_at > created_at`),
    check("retail_online_orders_check1", sql`fulfillment <> 'delivery' OR nullif(trim(address),'') IS NOT NULL`),
  ]
);

export const retailOnlineAllocations = pgTable(
  "retail_online_allocations",
  {
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    variantId: integer("variant_id")
      .notNull()
      .references(() => retailProductVariants.id),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 20, scale: 6 }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "retail_online_allocations_pkey",
      columns: [table.companyId, table.orderId, table.variantId, table.locationId],
    }),
    foreignKey({
      columns: [table.companyId, table.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
      name: "retail_online_allocations_company_id_order_id_fkey",
    }),
    index("retail_online_inventory").on(table.companyId, table.variantId, table.locationId),
    check("retail_online_allocations_quantity_check", sql`quantity > 0`),
    check("retail_online_allocations_unit_price_check", sql`unit_price >= 0`),
  ]
);

/** One durable staff notification per committed online reservation. */
export const retailOnlineWhatsappOutbox = pgTable(
  "retail_online_whatsapp_outbox",
  {
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    message: text("message").notNull(),
    state: text("state").notNull().default("queued"),
    chatId: text("chat_id"),
    instanceId: text("instance_id"),
    providerMessageId: text("provider_message_id"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    resultCode: text("result_code"),
  },
  (table) => [
    primaryKey({ name: "retail_online_whatsapp_outbox_pkey", columns: [table.companyId, table.orderId] }),
    foreignKey({
      columns: [table.companyId, table.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
      name: "retail_online_whatsapp_outbox_company_id_order_id_fkey",
    }),
    index("retail_online_whatsapp_due")
      .on(table.companyId, table.nextAttemptAt)
      .where(sql`state = 'queued'`),
    index("retail_online_whatsapp_stale")
      .on(table.startedAt)
      .where(sql`state = 'sending'`),
    check("retail_online_whatsapp_outbox_message_check", sql`length(message) BETWEEN 1 AND 19000`),
    check(
      "retail_online_whatsapp_outbox_state_check",
      sql`state IN ('queued','sending','accepted','failed','uncertain','skipped')`
    ),
    check("retail_online_whatsapp_outbox_attempts_check", sql`attempts BETWEEN 0 AND 3`),
    check("retail_online_whatsapp_outbox_check", sql`(chat_id IS NULL) = (instance_id IS NULL)`),
    check("retail_online_whatsapp_outbox_check1", sql`state <> 'accepted' OR provider_message_id IS NOT NULL`),
  ]
);

/** Per-tenant, short-lived, rate-limited verification for guest checkout. */
export const retailOnlinePhoneChallenges = pgTable(
  "retail_online_phone_challenges",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    requestId: uuid("request_id").notNull(),
    phone: text("phone").notNull(),
    codeHash: text("code_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`(statement_timestamp() + interval '5 minutes')`),
    attempts: integer("attempts").notNull().default(0),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ name: "retail_online_phone_challenges_pkey", columns: [table.companyId, table.requestId] }),
    index("retail_online_phone_challenge_by_phone").on(table.companyId, table.phone, table.createdAt),
    index("retail_online_phone_challenge_window").on(table.companyId, table.createdAt),
    index("retail_online_phone_challenge_cleanup").on(table.createdAt),
    check("retail_online_phone_challenges_phone_check", sql`phone ~ '^\\+[1-9][0-9]{7,14}$'`),
    check("retail_online_phone_challenges_code_hash_check", sql`length(code_hash) = 64`),
    check("retail_online_phone_challenges_attempts_check", sql`attempts BETWEEN 0 AND 5`),
    check("retail_online_phone_challenges_check", sql`expires_at > created_at`),
    check("retail_online_phone_challenges_check1", sql`consumed_at IS NULL OR verified_at IS NOT NULL`),
  ]
);

/** Each staff decision, kept even if an approved reservation is later cancelled. */
export const retailOnlineOrderDecisions = pgTable(
  "retail_online_order_decisions",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    actorId: varchar("actor_id")
      .notNull()
      .references(() => users.id),
    previousStatus: text("previous_status").notNull(),
    decision: text("decision").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId, table.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
      name: "retail_online_order_decisions_company_id_order_id_fkey",
    }),
    index("retail_online_order_decisions_history").on(table.companyId, table.orderId, table.id),
    check("retail_online_order_decisions_previous_status_check", sql`previous_status IN ('pending','approved')`),
    check("retail_online_order_decisions_decision_check", sql`decision IN ('approved','rejected','cancelled')`),
    check("retail_online_order_decisions_reason_check", sql`length(reason) <= 500`),
  ]
);

/** A location of an online order is fulfilled by exactly one POS sale; allocations are retained. */
export const retailOnlineFulfillments = pgTable(
  "retail_online_fulfillments",
  {
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id),
    saleId: integer("sale_id")
      .notNull()
      .references(() => retailPosSales.id),
    actorId: varchar("actor_id")
      .notNull()
      .references(() => users.id),
    requestHash: text("request_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
  },
  (table) => [
    primaryKey({
      name: "retail_online_fulfillments_pkey",
      columns: [table.companyId, table.orderId, table.locationId],
    }),
    unique("retail_online_fulfillments_sale_id_key").on(table.saleId),
    foreignKey({
      columns: [table.companyId, table.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
      name: "retail_online_fulfillments_company_id_order_id_fkey",
    }),
  ]
);
