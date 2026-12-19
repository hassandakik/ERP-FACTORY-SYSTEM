import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  decimal,
  boolean,
  timestamp,
  uniqueIndex,
  unique,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { companies } from "../common";

export const businessAlerts = pgTable(
  "business_alerts",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    alertType: text("alert_type").notNull(),
    severity: text("severity").notNull().default("warning"),
    title: text("title").notNull(),
    message: text("message").notNull(),
    targetTable: text("target_table"),
    targetRecordId: integer("target_record_id"),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at"),
    dismissedBy: varchar("dismissed_by", { length: 100 }),
    metadata: jsonb("metadata"),
  },
  (t) => ({
    companyIdx: index("business_alerts_company_idx").on(t.companyId),
    statusIdx: index("business_alerts_status_idx").on(t.status),
  })
);

export type BusinessAlert = typeof businessAlerts.$inferSelect;

export const labelDesignColors = pgTable("label_design_colors", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  label: text("label").notNull(),
  colorHex: text("color_hex").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  imageData: text("image_data"),
  imageUpdatedAt: timestamp("image_updated_at"),
});

export type LabelDesignColor = typeof labelDesignColors.$inferSelect;
export const insertLabelDesignColorSchema = createInsertSchema(labelDesignColors).omit({ id: true, createdAt: true });
export type InsertLabelDesignColor = z.infer<typeof insertLabelDesignColorSchema>;

export const codePatchHistory = pgTable(
  "code_patch_history",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    filePath: text("file_path").notNull(),
    description: text("description"),
    originalContent: text("original_content"),
    newContent: text("new_content"),
    appliedByUserId: text("applied_by_user_id"),
    appliedAt: timestamp("applied_at").notNull().defaultNow(),
    commitHash: text("commit_hash"),
    revertedAt: timestamp("reverted_at"),
  },
  (t) => ({
    companyIdx: index("code_patch_history_company_idx").on(t.companyId),
  })
);

export type CodePatchHistory = typeof codePatchHistory.$inferSelect;
export const insertCodePatchHistorySchema = createInsertSchema(codePatchHistory).omit({ id: true, appliedAt: true });
export type InsertCodePatchHistory = z.infer<typeof insertCodePatchHistorySchema>;

export const importBatches = pgTable(
  "import_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    importType: text("import_type").notNull(),
    fileName: text("file_name").notNull(),
    fileSize: integer("file_size"),
    uploadedByUserId: varchar("uploaded_by_user_id", { length: 100 }).notNull(),
    uploadedByUsername: text("uploaded_by_username").notNull(),
    status: text("status").notNull().default("applied"),
    totalRows: integer("total_rows").notNull().default(0),
    validRows: integer("valid_rows").notNull().default(0),
    invalidRows: integer("invalid_rows").notNull().default(0),
    createdRecords: jsonb("created_records"),
    updatedRecords: jsonb("updated_records"),
    errorSummary: jsonb("error_summary"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    appliedAt: timestamp("applied_at"),
    rolledBackAt: timestamp("rolled_back_at"),
  },
  (t) => ({
    companyIdx: index("import_batches_company_idx").on(t.companyId),
  })
);

export const supplierProfitPoOverrides = pgTable(
  "supplier_profit_po_overrides",
  {
    id: serial("id").primaryKey(),
    supplierId: integer("supplier_id").notNull(),
    stockItemId: integer("stock_item_id").notNull(),
    poPrice: decimal("po_price", { precision: 20, scale: 4 }),
    avgPrice: decimal("avg_price", { precision: 20, scale: 4 }),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex("supplier_profit_po_overrides_uniq").on(t.supplierId, t.stockItemId),
  })
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    // Stable identity for retried business events; nullable for legacy producers.
    idempotencyKey: text("idempotency_key"),
    recipientUserId: varchar("recipient_user_id").notNull(),
    eventType: text("event_type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    entityType: text("entity_type"),
    entityId: integer("entity_id"),
    triggeredByUserId: varchar("triggered_by_user_id"),
    companyId: integer("company_id"),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyRecipientKeyUnique: uniqueIndex("notifications_company_recipient_idempotency_uidx")
      .on(t.companyId, t.recipientUserId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    recipientCompanyCreatedIdx: index("notifications_recipient_company_created_idx").on(
      t.recipientUserId,
      t.companyId,
      t.createdAt.desc()
    ),
  })
);
export type Notification = typeof notifications.$inferSelect;

export const notificationRules = pgTable(
  "notification_rules",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    eventType: text("event_type").notNull(),
    recipientUserId: varchar("recipient_user_id").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    recipientEventCompanyUnique: uniqueIndex("notification_rules_company_event_recipient_uidx").on(
      t.companyId,
      t.eventType,
      t.recipientUserId
    ),
    companyEventIdx: index("notification_rules_company_event_idx").on(t.companyId, t.eventType),
  })
);
export type NotificationRule = typeof notificationRules.$inferSelect;

/** Each browser installation owns a separate, revocable Web Push subscription. */
export const notificationPushSubscriptions = pgTable(
  "notification_push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 100 }).notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    lastSuccessAt: timestamp("last_success_at"),
    disabledAt: timestamp("disabled_at"),
  },
  (t) => ({
    userIdx: index("notification_push_subscriptions_user_idx").on(t.userId),
  })
);
export type NotificationPushSubscription = typeof notificationPushSubscriptions.$inferSelect;

/** Durable retry queue for one notification/device; unique to prevent duplicate jobs. */
export const notificationPushDeliveries = pgTable(
  "notification_push_deliveries",
  {
    id: serial("id").primaryKey(),
    notificationId: integer("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    subscriptionId: integer("subscription_id")
      .notNull()
      .references(() => notificationPushSubscriptions.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at").notNull().defaultNow(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at"),
  },
  (t) => ({
    notificationSubscriptionUnique: uniqueIndex("notification_push_deliveries_event_device_uidx").on(
      t.notificationId,
      t.subscriptionId
    ),
    pendingIdx: index("notification_push_deliveries_pending_idx").on(t.status, t.nextAttemptAt),
  })
);

export const factoryLabelDesignColors = pgTable(
  "factory_label_design_colors",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    slug: text("slug").notNull(),
    label: text("label").notNull(),
    colorHex: text("color_hex").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    imageData: text("image_data"),
    imageUpdatedAt: timestamp("image_updated_at"),
  },
  (t) => ({
    companySlug: unique("factory_label_design_colors_company_slug_key").on(t.companyId, t.slug),
  })
);
