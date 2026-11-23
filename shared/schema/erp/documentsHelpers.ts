// Extracted from ./documents.ts
import { pgTable, text, varchar, serial, integer, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { companies } from "../common";
import { suppliers } from "./parties";
import { customers } from "./vouchers";

export const customerLogos = pgTable(
  "customer_logos",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    filePath: varchar("file_path", { length: 500 }).notNull(),
    mimeType: varchar("mime_type", { length: 50 }).notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("customer_logos_company_idx").on(t.companyId),
  })
);

export const supplierProformas = pgTable(
  "supplier_proformas",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    reference: varchar("reference", { length: 200 }).notNull(),
    notes: text("notes"),
    isStarred: boolean("is_starred").notNull().default(false),
    destinationCompanyId: integer("destination_company_id").references(() => companies.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("supplier_proformas_company_idx").on(t.companyId),
  })
);

export const storedFiles = pgTable(
  "stored_files",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    folderId: integer("folder_id"),
    fileName: text("file_name").notNull(),
    displayName: text("display_name"),
    fileType: text("file_type").notNull(),
    fileSize: integer("file_size").notNull(),
    fileData: text("file_data").notNull(),
    description: text("description"),
    uploadedBy: varchar("uploaded_by"),
    uploadedAt: timestamp("uploaded_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("stored_files_company_idx").on(t.companyId),
  })
);
