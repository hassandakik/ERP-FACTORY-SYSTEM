import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies, locations } from "../common";
import { containers } from "../containersCore";
import { vouchers } from "./vouchers";

/**
 * POS sales made optional because the container that supplied their stock had
 * its offload reversed. The next offload of that container posts them again at
 * the new cost and stamps `restoredAt`; a row without it is still held.
 */
export const containerOffloadSuspendedSales = pgTable(
  "container_offload_suspended_sales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    containerId: integer("container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "cascade" }),
    voucherId: integer("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "cascade" }),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    suspendedBy: text("suspended_by"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }).notNull().defaultNow(),
    restoredBy: text("restored_by"),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
  },
  (table) => ({
    heldVoucherUnique: uniqueIndex("container_offload_suspended_sales_held_voucher_unique")
      .on(table.voucherId)
      .where(sql`restored_at IS NULL`),
    containerIdx: index("container_offload_suspended_sales_container_idx").on(table.companyId, table.containerId),
  })
);
export type ContainerOffloadSuspendedSale = typeof containerOffloadSuspendedSales.$inferSelect;
