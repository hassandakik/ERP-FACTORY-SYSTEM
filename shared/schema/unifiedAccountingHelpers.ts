// Extracted from ./unifiedAccounting.ts
/** Column helpers and column sets shared by the unified accounting tables. */
import { bigserial, integer, varchar, text, numeric, timestamp } from "drizzle-orm/pg-core";
import { companies } from "./common";
import { vouchers } from "./erp/vouchers";
import { propertyContracts, propertyUnits } from "./properties";

export const createdAt = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/** Columns of `accounting_rental_expense_links`; the table and its constraints are declared in ./unifiedAccounting.ts. */
export const accountingRentalExpenseLinksColumns = {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  companyId: integer("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  module: varchar("module", { length: 12 }).notNull(),
  contractId: integer("contract_id")
    .notNull()
    .references(() => propertyContracts.id, { onDelete: "restrict" }),
  unitId: integer("unit_id")
    .notNull()
    .references(() => propertyUnits.id, { onDelete: "restrict" }),
  voucherId: integer("voucher_id")
    .notNull()
    .references(() => vouchers.id, { onDelete: "restrict" }),
  category: varchar("category", { length: 32 }).notNull(),
  allocatedUsd: numeric("allocated_usd", { precision: 20, scale: 6 }).notNull(),
  note: text("note"),
  taggedBy: text("tagged_by").notNull(),
  clientRequestKey: varchar("client_request_key", { length: 128 }),
  taggedAt: createdAt("tagged_at"),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  voidedBy: text("voided_by"),
  voidReason: text("void_reason"),
};
