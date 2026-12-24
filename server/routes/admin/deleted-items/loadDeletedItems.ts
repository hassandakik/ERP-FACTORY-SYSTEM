// Extracted from ./list.ts
import { db } from "../../../db";
import {
  factoryCategories,
  factoryBaleProducts,
  factoryContainers,
  factoryRawStock,
  factoryRawMaterialAdjustments,
  factoryMixBatches,
  factoryBales,
  customerProformas,
  customerOrders,
  stockItems,
  stockGroups,
  bankAccounts,
  vouchers,
  customers,
  locations,
  employees,
  ledgerAccounts,
} from "@shared/schema";
import { eq, and, desc, isNotNull } from "drizzle-orm";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export async function loadDeletedItems(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    return { done: true as const, value: sendNoCompanySelected(res) };
  }

  // Get deleted locations
  const deletedLocations = await db
    .select()
    .from(locations)
    .where(and(eq(locations.companyId, companyId), isNotNull(locations.deletedAt)))
    .orderBy(desc(locations.deletedAt));

  // Get deleted stock items
  const deletedStockItems = await db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), isNotNull(stockItems.deletedAt)))
    .orderBy(desc(stockItems.deletedAt));

  // Get deleted stock groups
  const deletedStockGroups = await db
    .select()
    .from(stockGroups)
    .where(and(eq(stockGroups.companyId, companyId), isNotNull(stockGroups.deletedAt)))
    .orderBy(desc(stockGroups.deletedAt));

  // Get deleted ledger accounts
  const deletedLedgerAccounts = await db
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), isNotNull(ledgerAccounts.deletedAt)))
    .orderBy(desc(ledgerAccounts.deletedAt));

  // Get deleted employees
  const deletedEmployees = await db
    .select()
    .from(employees)
    .where(and(eq(employees.companyId, companyId), isNotNull(employees.deletedAt)))
    .orderBy(desc(employees.deletedAt));

  // Get deleted customers
  const deletedCustomers = await db
    .select()
    .from(customers)
    .where(and(eq(customers.companyId, companyId), isNotNull(customers.deletedAt)))
    .orderBy(desc(customers.deletedAt));

  // Note: Vouchers are not included in deleted items because they are hard-deleted
  // with inventory reversal due to complex business logic. They cannot be recovered.

  // Get deleted suppliers. Wave 18 (B): suppliers are company-owned
  // (suppliers.company_id); only the active company's are listed.
  const deletedSuppliers = await db
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, companyId), isNotNull(companyScopedSuppliers.deletedAt)))
    .orderBy(desc(companyScopedSuppliers.deletedAt));

  // Get deleted bank accounts
  const deletedBankAccounts = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.companyId, companyId), isNotNull(bankAccounts.deletedAt)))
    .orderBy(desc(bankAccounts.deletedAt));

  // Get deleted vouchers (payments, receipts, journals, stock transfers, POS sales, etc.)
  const deletedVouchers = await db
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), isNotNull(vouchers.deletedAt)))
    .orderBy(desc(vouchers.deletedAt));

  // === Wave 1: Factory + Customer Order soft-deleted records ===
  const [
    deletedFactoryCategories,
    deletedFactoryBaleProducts,
    deletedFactoryContainers,
    deletedFactoryRawStock,
    deletedFactoryRawMaterialAdjustments,
    deletedFactoryMixBatches,
    deletedFactoryBales,
    deletedCustomerProformas,
    deletedCustomerOrders,
  ] = await Promise.all([
    db
      .select()
      .from(factoryCategories)
      .where(and(eq(factoryCategories.companyId, companyId), isNotNull(factoryCategories.deletedAt)))
      .orderBy(desc(factoryCategories.deletedAt)),
    db
      .select()
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), isNotNull(factoryBaleProducts.deletedAt)))
      .orderBy(desc(factoryBaleProducts.deletedAt)),
    db
      .select()
      .from(factoryContainers)
      .where(and(eq(factoryContainers.companyId, companyId), isNotNull(factoryContainers.deletedAt)))
      .orderBy(desc(factoryContainers.deletedAt)),
    db
      .select()
      .from(factoryRawStock)
      .where(and(eq(factoryRawStock.companyId, companyId), isNotNull(factoryRawStock.deletedAt)))
      .orderBy(desc(factoryRawStock.deletedAt)),
    db
      .select()
      .from(factoryRawMaterialAdjustments)
      .where(
        and(eq(factoryRawMaterialAdjustments.companyId, companyId), isNotNull(factoryRawMaterialAdjustments.deletedAt))
      )
      .orderBy(desc(factoryRawMaterialAdjustments.deletedAt)),
    db
      .select()
      .from(factoryMixBatches)
      .where(and(eq(factoryMixBatches.companyId, companyId), isNotNull(factoryMixBatches.deletedAt)))
      .orderBy(desc(factoryMixBatches.deletedAt)),
    db
      .select()
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), isNotNull(factoryBales.deletedAt)))
      .orderBy(desc(factoryBales.deletedAt)),
    db
      .select()
      .from(customerProformas)
      .where(and(eq(customerProformas.companyId, companyId), isNotNull(customerProformas.deletedAt)))
      .orderBy(desc(customerProformas.deletedAt)),
    db
      .select()
      .from(customerOrders)
      .where(and(eq(customerOrders.companyId, companyId), isNotNull(customerOrders.deletedAt)))
      .orderBy(desc(customerOrders.deletedAt)),
  ]);
  return {
    done: false as const,
    companyId,
    deletedLocations,
    deletedStockItems,
    deletedStockGroups,
    deletedLedgerAccounts,
    deletedEmployees,
    deletedCustomers,
    deletedSuppliers,
    deletedBankAccounts,
    deletedVouchers,
    deletedFactoryCategories,
    deletedFactoryBaleProducts,
    deletedFactoryContainers,
    deletedFactoryRawStock,
    deletedFactoryRawMaterialAdjustments,
    deletedFactoryMixBatches,
    deletedFactoryBales,
    deletedCustomerProformas,
    deletedCustomerOrders,
  };
}
