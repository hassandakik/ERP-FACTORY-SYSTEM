import { customType, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Short-lived data one request leaves for a later one, whichever server answers it (migration 0123). */
export const temporaryServerData = pgTable(
  "temporary_server_data",
  {
    id: text("id").primaryKey(),
    payload: bytea("payload").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("temporary_server_data_expires_at_idx").on(t.expiresAt)]
);
