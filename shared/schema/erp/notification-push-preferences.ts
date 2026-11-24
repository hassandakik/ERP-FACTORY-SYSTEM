import { boolean, integer, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";

/** Per-user, per-company Web Push delivery preferences. */
export const notificationPushPreferences = pgTable(
  "notification_push_preferences",
  {
    userId: varchar("user_id", { length: 100 }).notNull(),
    companyId: integer("company_id").notNull(),
    muteAll: boolean("mute_all").notNull().default(false),
    muteErp: boolean("mute_erp").notNull().default(false),
    muteFactory: boolean("mute_factory").notNull().default(false),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.companyId], name: "notification_push_preferences_pkey" }),
  })
);
