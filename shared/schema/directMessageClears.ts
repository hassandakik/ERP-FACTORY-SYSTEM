import { integer, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";

/** The newest message each person has cleared from their own view of a conversation. */
export const directMessageClears = pgTable(
  "direct_message_clears",
  {
    userId: varchar("user_id").notNull(),
    partnerId: varchar("partner_id").notNull(),
    clearedThroughId: integer("cleared_through_id").notNull(),
    clearedAt: timestamp("cleared_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "direct_message_clears_pkey", columns: [t.userId, t.partnerId] })]
);
