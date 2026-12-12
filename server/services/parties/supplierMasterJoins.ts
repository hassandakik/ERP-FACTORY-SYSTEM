/**
 * Voucher-entry supplier lookups through the one supplier master
 * (supplier_masters, migration 0072; docs/engineering/single-masters.md).
 *
 * A voucher entry names its supplier through one of two fork columns:
 * `supplier_id` (ERP `suppliers`) or `factory_supplier_id` (`factory_suppliers`).
 * Readers join the master once per column, through these aliases, instead of
 * joining each fork table with its own name column (`legal_name` vs `name`).
 */
import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { supplierMasters, voucherEntries } from "@shared/schema";

/** The master row of an entry's ERP supplier (`voucher_entries.supplier_id`). */
export const erpSupplierMaster = alias(supplierMasters, "erp_supplier_master");
/** The master row of an entry's Factory supplier (`voucher_entries.factory_supplier_id`). */
export const factorySupplierMaster = alias(supplierMasters, "factory_supplier_master");

export const erpSupplierMasterJoin = eq(erpSupplierMaster.erpSupplierId, voucherEntries.supplierId);
export const factorySupplierMasterJoin = eq(factorySupplierMaster.factorySupplierId, voucherEntries.factorySupplierId);
