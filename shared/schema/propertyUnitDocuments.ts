import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { companies } from "./common";
import { propertyUnits } from "./properties";

// File bytes are durable in PostgreSQL, never in an ephemeral application directory.
// List and mutation responses must select only metadata.
export const propertyUnitDocuments = pgTable(
  "property_unit_documents",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    module: text("module").notNull(),
    unitId: integer("unit_id")
      .notNull()
      .references(() => propertyUnits.id, { onDelete: "restrict" }),
    displayName: text("display_name").notNull(),
    originalName: text("original_name").notNull(),
    fileType: text("file_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    fileData: text("file_data").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    byUnit: index("property_unit_documents_scope_idx").on(t.companyId, t.module, t.unitId),
    moduleCheck: check("property_unit_documents_module_check", sql`${t.module} IN ('PROPERTIES', 'ERP', 'FACTORY')`),
    sizeCheck: check("property_unit_documents_size_bytes_check", sql`${t.sizeBytes} BETWEEN 1 AND 26214400`),
  })
);
