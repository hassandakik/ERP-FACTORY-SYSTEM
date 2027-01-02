import { decimal, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies, locations } from "./common";
import { vouchers } from "./erp";
import { spContainers } from "./spHelpers";

/**
 * Golden Coast POS sales made optional because the Supplier Partner container
 * that supplied their stock had its offload reversed. The next offload of that
 * container posts them again at the new cost and stamps `restoredAt`; a row
 * without it is still held. `settlementPayableUsd` is what the sale's cash
 * settlement had moved to the supplier payable when it was retired with the
 * sale, so the same settlement is posted again; null when the sale had none.
 */
export const spOffloadSuspendedSales = pgTable(
  "sp_offload_suspended_sales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    spContainerId: integer("sp_container_id")
      .notNull()
      .references(() => spContainers.id, { onDelete: "restrict" }),
    voucherId: integer("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "cascade" }),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    settlementPayableUsd: decimal("settlement_payable_usd", { precision: 20, scale: 2 }),
    suspendedBy: text("suspended_by"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }).notNull().defaultNow(),
    restoredBy: text("restored_by"),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
  },
  (table) => ({
    heldVoucherUnique: uniqueIndex("sp_offload_suspended_sales_held_voucher_unique")
      .on(table.voucherId)
      .where(sql`restored_at IS NULL`),
    containerIdx: index("sp_offload_suspended_sales_container_idx").on(table.companyId, table.spContainerId),
  })
);
export type SpOffloadSuspendedSale = typeof spOffloadSuspendedSales.$inferSelect;
