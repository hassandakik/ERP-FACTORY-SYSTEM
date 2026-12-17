/**
 * Retail online orders: guest reservations, their stock holds, staff
 * decisions, POS fulfilment and the staff WhatsApp notification outbox.
 *
 * Created by migrations 0086 to 0090 (retail_order_reservations,
 * retail_order_whatsapp_outbox, retail_order_phone_verification,
 * retail_online_order_decisions, retail_online_fulfillment). The migrations own
 * the schema, including row level security, the company scope policies, the
 * retail_active_holds view and the inventory guard trigger; these declarations
 * give typed queries and drizzle-kit the same tables, column for column, with
 * the constraint names PostgreSQL gave them.
 */
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies, locations } from "./common";
import { retailProductVariants } from "./retail";
import { retailPosSales } from "./retailPos";
import { users } from "./users";

/**
 * Every table has row level security with one permissive policy that limits
 * reads and writes to the session's company scope.
 */
function companyScopePolicy(name: string) {
  return pgPolicy(name, {
    as: "permissive",
    for: "all",
    to: "public",
    using: sql`erp_company_scope_matches(company_id)`,
    withCheck: sql`erp_company_scope_matches(company_id)`,
  });
}

/** Internal order ledger. A hold never changes inventory, cost or vouchers. */
export const retailOnlineOrders = pgTable(
  "retail_online_orders",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id")
      .notNull()
      .default(sql`gen_random_uuid()`),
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
      .default(sql`(statement_timestamp() + '24:00:00'::interval)`),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: varchar("decided_by"),
  },
  (t) => [
    primaryKey({ name: "retail_online_orders_pkey", columns: [t.companyId, t.id] }),
    unique("retail_online_orders_company_id_request_id_key").on(t.companyId, t.requestId),
    foreignKey({
      name: "retail_online_orders_company_id_fkey",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "retail_online_orders_decided_by_fkey",
      columns: [t.decidedBy],
      foreignColumns: [users.id],
    }),
    check("retail_online_orders_fulfillment_check", sql`fulfillment IN ('delivery','pickup')`),
    check(
      "retail_online_orders_status_check",
      sql`status IN ('pending','approved','rejected','cancelled','expired','completed')`
    ),
    check("retail_online_orders_check", sql`expires_at > created_at`),
    check("retail_online_orders_check1", sql`fulfillment <> 'delivery' OR nullif(trim(address),'') IS NOT NULL`),
    index("retail_online_expiry").on(t.expiresAt).where(sql`status='pending'`),
    index("retail_online_phone").on(t.companyId, t.phone).where(sql`status='pending'`),
    index("retail_online_order_staff_inbox").on(t.companyId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()),
    companyScopePolicy("retail_order_scope"),
  ]
);

/** Units held for an order at one location, until it is fulfilled or released. */
export const retailOnlineAllocations = pgTable(
  "retail_online_allocations",
  {
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    variantId: integer("variant_id").notNull(),
    locationId: integer("location_id").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 20, scale: 6 }).notNull(),
  },
  (t) => [
    primaryKey({
      name: "retail_online_allocations_pkey",
      columns: [t.companyId, t.orderId, t.variantId, t.locationId],
    }),
    foreignKey({
      name: "retail_online_allocations_company_id_order_id_fkey",
      columns: [t.companyId, t.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
    }),
    foreignKey({
      name: "retail_online_allocations_variant_id_fkey",
      columns: [t.variantId],
      foreignColumns: [retailProductVariants.id],
    }),
    foreignKey({
      name: "retail_online_allocations_location_id_fkey",
      columns: [t.locationId],
      foreignColumns: [locations.id],
    }),
    check("retail_online_allocations_quantity_check", sql`quantity > 0`),
    check("retail_online_allocations_unit_price_check", sql`unit_price >= 0`),
    index("retail_online_inventory").on(t.companyId, t.variantId, t.locationId),
    companyScopePolicy("retail_allocation_scope"),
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
  (t) => [
    primaryKey({ name: "retail_online_whatsapp_outbox_pkey", columns: [t.companyId, t.orderId] }),
    foreignKey({
      name: "retail_online_whatsapp_outbox_company_id_order_id_fkey",
      columns: [t.companyId, t.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
    }),
    check("retail_online_whatsapp_outbox_message_check", sql`length(message) BETWEEN 1 AND 19000`),
    check(
      "retail_online_whatsapp_outbox_state_check",
      sql`state IN ('queued','sending','accepted','failed','uncertain','skipped')`
    ),
    check("retail_online_whatsapp_outbox_attempts_check", sql`attempts BETWEEN 0 AND 3`),
    check("retail_online_whatsapp_outbox_check", sql`(chat_id IS NULL) = (instance_id IS NULL)`),
    check("retail_online_whatsapp_outbox_check1", sql`state <> 'accepted' OR provider_message_id IS NOT NULL`),
    index("retail_online_whatsapp_due").on(t.companyId, t.nextAttemptAt).where(sql`state='queued'`),
    index("retail_online_whatsapp_stale").on(t.startedAt).where(sql`state='sending'`),
    companyScopePolicy("retail_online_whatsapp_scope"),
  ]
);

/** Per-tenant, short-lived, rate-limited phone verification for guest checkout. */
export const retailOnlinePhoneChallenges = pgTable(
  "retail_online_phone_challenges",
  {
    companyId: integer("company_id").notNull(),
    requestId: uuid("request_id").notNull(),
    phone: text("phone").notNull(),
    codeHash: text("code_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`(statement_timestamp() + '00:05:00'::interval)`),
    attempts: integer("attempts").notNull().default(0),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "retail_online_phone_challenges_pkey", columns: [t.companyId, t.requestId] }),
    foreignKey({
      name: "retail_online_phone_challenges_company_id_fkey",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    check("retail_online_phone_challenges_phone_check", sql`phone ~ '^\\+[1-9][0-9]{7,14}$'`),
    check("retail_online_phone_challenges_code_hash_check", sql`length(code_hash)=64`),
    check("retail_online_phone_challenges_attempts_check", sql`attempts BETWEEN 0 AND 5`),
    check("retail_online_phone_challenges_check", sql`expires_at>created_at`),
    check("retail_online_phone_challenges_check1", sql`consumed_at IS NULL OR verified_at IS NOT NULL`),
    index("retail_online_phone_challenge_by_phone").on(t.companyId, t.phone, t.createdAt),
    index("retail_online_phone_challenge_window").on(t.companyId, t.createdAt),
    index("retail_online_phone_challenge_cleanup").on(t.createdAt),
    companyScopePolicy("retail_online_phone_challenge_scope"),
  ]
);

/** Each staff decision, kept even if an approved reservation is later cancelled. */
export const retailOnlineOrderDecisions = pgTable(
  "retail_online_order_decisions",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    actorId: varchar("actor_id").notNull(),
    previousStatus: text("previous_status").notNull(),
    decision: text("decision").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
  },
  (t) => [
    foreignKey({
      name: "retail_online_order_decisions_company_id_order_id_fkey",
      columns: [t.companyId, t.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
    }),
    foreignKey({
      name: "retail_online_order_decisions_actor_id_fkey",
      columns: [t.actorId],
      foreignColumns: [users.id],
    }),
    check("retail_online_order_decisions_previous_status_check", sql`previous_status IN ('pending','approved')`),
    check("retail_online_order_decisions_decision_check", sql`decision IN ('approved','rejected','cancelled')`),
    check("retail_online_order_decisions_reason_check", sql`length(reason)<=500`),
    index("retail_online_order_decisions_history").on(t.companyId, t.orderId, t.id),
    companyScopePolicy("retail_online_decision_scope"),
  ]
);

/** A location of an order is fulfilled by exactly one POS sale; allocations are retained. */
export const retailOnlineFulfillments = pgTable(
  "retail_online_fulfillments",
  {
    companyId: integer("company_id").notNull(),
    orderId: uuid("order_id").notNull(),
    locationId: integer("location_id").notNull(),
    saleId: integer("sale_id").notNull().unique("retail_online_fulfillments_sale_id_key"),
    actorId: varchar("actor_id").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`statement_timestamp()`),
  },
  (t) => [
    primaryKey({ name: "retail_online_fulfillments_pkey", columns: [t.companyId, t.orderId, t.locationId] }),
    foreignKey({
      name: "retail_online_fulfillments_company_id_order_id_fkey",
      columns: [t.companyId, t.orderId],
      foreignColumns: [retailOnlineOrders.companyId, retailOnlineOrders.id],
    }),
    foreignKey({
      name: "retail_online_fulfillments_location_id_fkey",
      columns: [t.locationId],
      foreignColumns: [locations.id],
    }),
    foreignKey({
      name: "retail_online_fulfillments_sale_id_fkey",
      columns: [t.saleId],
      foreignColumns: [retailPosSales.id],
    }),
    foreignKey({
      name: "retail_online_fulfillments_actor_id_fkey",
      columns: [t.actorId],
      foreignColumns: [users.id],
    }),
    companyScopePolicy("retail_online_fulfillment_scope"),
  ]
);
