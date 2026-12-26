import { customType, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { companies } from "./common";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Pictures people upload, by the folder and file name in their address (migration 0119). */
export const uploadedImages = pgTable(
  "uploaded_images",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    content: bytea("content").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "uploaded_images_pkey", columns: [t.companyId, t.storageKey] })]
);
