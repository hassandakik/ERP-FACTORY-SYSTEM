// Extracted from ./notifications.ts
import {
  pgTable,
  check,
  bigserial,
  text,
  timestamp,
  integer,
  index,
  foreignKey,
  unique,
  bigint,
  boolean,
  date,
  time,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies, locations } from "../common";
import { stockCategories, stockGroups } from "../inventory";

export const scheduledWhatsappOccurrences = pgTable(
  "scheduled_whatsapp_occurrences",
  {
    id: bigserial({ mode: "number" }).primaryKey().notNull(),
    jobType: text("job_type").notNull(),
    companyId: integer("company_id"),
    recipientKey: text("recipient_key").notNull(),
    recipientChatId: text("recipient_chat_id").notNull(),
    scheduledLocalDate: date("scheduled_local_date").notNull(),
    scheduledLocalHour: integer("scheduled_local_hour").notNull(),
    occurrenceKey: text("occurrence_key").notNull(),
    status: text().default("claimed").notNull(),
    claimToken: text("claim_token"),
    claimExpiresAt: timestamp("claim_expires_at", { withTimezone: true }),
    deliveryStartedAt: timestamp("delivery_started_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("scheduled_whatsapp_occurrences_recipient_idx").using(
      "btree",
      table.jobType,
      table.companyId,
      table.recipientKey,
      table.createdAt.desc().nullsFirst()
    ),
    index("scheduled_whatsapp_occurrences_retry_idx").using(
      "btree",
      table.jobType,
      table.status,
      table.createdAt.desc().nullsFirst()
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: "scheduled_whatsapp_occurrences_company_id_fkey",
    }).onDelete("set null"),
    unique("scheduled_whatsapp_occurrences_key_unique").on(table.occurrenceKey),
    check(
      "scheduled_whatsapp_occurrences_hour_check",
      sql`(scheduled_local_hour >= 0) AND (scheduled_local_hour <= 23)`
    ),
    check(
      "scheduled_whatsapp_occurrences_status_check",
      sql`status = ANY (ARRAY['claimed'::text, 'delivering'::text, 'partial'::text, 'failed'::text, 'sent'::text])`
    ),
  ]
);

export const scheduledWhatsappAttachments = pgTable(
  "scheduled_whatsapp_attachments",
  {
    id: bigserial({ mode: "number" }).primaryKey().notNull(),
    occurrenceId: bigint("occurrence_id", { mode: "number" }).notNull(),
    attachmentKey: text("attachment_key").notNull(),
    status: text().default("pending").notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    lastError: text("last_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("scheduled_whatsapp_attachments_status_idx").using("btree", table.occurrenceId, table.status),
    foreignKey({
      columns: [table.occurrenceId],
      foreignColumns: [scheduledWhatsappOccurrences.id],
      name: "scheduled_whatsapp_attachments_occurrence_id_fkey",
    }).onDelete("cascade"),
    unique("scheduled_whatsapp_attachments_occurrence_key_unique").on(table.occurrenceId, table.attachmentKey),
    check(
      "scheduled_whatsapp_attachments_status_check",
      sql`status = ANY (ARRAY['pending'::text, 'sending'::text, 'failed'::text, 'sent'::text])`
    ),
  ]
);

export const locationWhatsappStockSchedules = pgTable(
  "location_whatsapp_stock_schedules",
  {
    locationId: integer("location_id").primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    enabled: boolean().default(false).notNull(),
    frequency: text().default("daily").notNull(),
    daysOfWeek: integer("days_of_week")
      .array()
      .default(sql`ARRAY[0, 1, 2, 3, 4, 5, 6]`)
      .notNull(),
    sendTime: time("send_time").default("18:00:00").notNull(),
    timezone: text().default("Africa/Lubumbashi").notNull(),
    includeCost: boolean("include_cost").default(false).notNull(),
    includeZeroStock: boolean("include_zero_stock").default(false).notNull(),
    includeNegativeStock: boolean("include_negative_stock").default(true).notNull(),
    stockGroupId: integer("stock_group_id"),
    categoryId: integer("category_id"),
    lastScheduledFor: date("last_scheduled_for"),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    lastError: text("last_error"),
    updatedByUserId: text("updated_by_user_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("location_whatsapp_stock_schedules_category_idx")
      .using("btree", table.companyId, table.categoryId)
      .where(sql`(category_id IS NOT NULL)`),
    index("location_whatsapp_stock_schedules_due_idx").using("btree", table.enabled, table.companyId, table.locationId),
    index("location_whatsapp_stock_schedules_group_idx")
      .using("btree", table.companyId, table.stockGroupId)
      .where(sql`(stock_group_id IS NOT NULL)`),
    foreignKey({
      columns: [table.locationId],
      foreignColumns: [locations.id],
      name: "location_whatsapp_stock_schedules_location_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.stockGroupId],
      foreignColumns: [stockGroups.id],
      name: "location_whatsapp_stock_schedules_stock_group_id_fkey",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.categoryId],
      foreignColumns: [stockCategories.id],
      name: "location_whatsapp_stock_schedules_category_id_fkey",
    }).onDelete("set null"),
    check(
      "location_whatsapp_stock_schedules_frequency_check",
      sql`frequency = ANY (ARRAY['daily'::text, 'selected_days'::text])`
    ),
  ]
);
