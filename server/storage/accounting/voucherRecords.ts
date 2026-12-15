// Extracted from ./vouchers.ts
import { visibleVoucherChargeSql } from "../../services/intercompany/retiredLocalChargeDaybook";
import type { PostingSourceIdentity } from "../../services/accounting/centralPostingEngine";
import { insertInfrastructureVoucher } from "../../services/accounting/infrastructureVoucherIdentity";
import { eq, and, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  erpSupplierMaster,
  erpSupplierMasterJoin,
  factorySupplierMaster,
  factorySupplierMasterJoin,
} from "../../services/parties/supplierMasterJoins";

import * as schema from "@shared/schema";
import type { Voucher, InsertVoucher } from "@shared/schema";

export async function getVoucherById(id: number): Promise<Voucher | undefined> {
  const [voucher] = await db.select().from(schema.vouchers).where(eq(schema.vouchers.id, id));
  return voucher;
}

export async function getVouchersByDateRange(
  companyId: number,
  startDate: string,
  endDate: string
): Promise<Voucher[]> {
  const vouchers = await db
    .select()
    .from(schema.vouchers)
    .where(
      and(
        eq(schema.vouchers.companyId, companyId),
        sql`${schema.vouchers.voucherDate} >= ${startDate}`,
        sql`${schema.vouchers.voucherDate} <= ${endDate}`,
        isNull(schema.vouchers.deletedAt),
        sql.raw(visibleVoucherChargeSql),
        sql`${schema.vouchers.voucherNumber} NOT LIKE 'SP-OTW-REV-%'`,
        sql`${schema.vouchers.voucherNumber} NOT LIKE 'SP-STOCK-%'`,
        sql`${schema.vouchers.voucherNumber} NOT LIKE 'SP-OPNSTK-%'`
      )
    );
  return vouchers;
}

export async function createVoucher(
  voucher: InsertVoucher & { postingSource: PostingSourceIdentity }
): Promise<Voucher> {
  const { postingSource, ...voucherFields } = voucher;
  const { voucher: created } = await insertInfrastructureVoucher(db, voucherFields, postingSource, voucherFields);
  return created;
}

export async function getVoucherEntriesByVoucher(voucherId: number) {
  const entries = await db
    .select({
      id: schema.voucherEntries.id,
      voucherId: schema.voucherEntries.voucherId,
      ledgerAccountId: schema.voucherEntries.ledgerAccountId,
      bankAccountId: schema.voucherEntries.bankAccountId,
      fixedAssetId: schema.voucherEntries.fixedAssetId,
      supplierId: schema.voucherEntries.supplierId,
      employeeId: schema.voucherEntries.employeeId,
      factorySupplierId: schema.voucherEntries.factorySupplierId,
      debitAmount: schema.voucherEntries.debitAmount,
      creditAmount: schema.voucherEntries.creditAmount,
      narration: schema.voucherEntries.narration,
      createdAt: schema.voucherEntries.createdAt,
      // Dual-currency fields (nullable for pre-backfill rows)
      transactionCurrency: schema.voucherEntries.transactionCurrency,
      transactionDebitAmount: schema.voucherEntries.transactionDebitAmount,
      transactionCreditAmount: schema.voucherEntries.transactionCreditAmount,
      baseDebitAmount: schema.voucherEntries.baseDebitAmount,
      baseCreditAmount: schema.voucherEntries.baseCreditAmount,
      historicalExchangeRate: schema.voucherEntries.historicalExchangeRate,
      rateConvention: schema.voucherEntries.rateConvention,
      accountName: schema.ledgerAccounts.name,
      accountCode: schema.ledgerAccounts.code,
      bankAccountName: schema.bankAccounts.name,
      bankAccountCode: schema.bankAccounts.code,
      fixedAssetName: schema.fixedAssets.name,
      fixedAssetCode: schema.fixedAssets.code,
      supplierName: erpSupplierMaster.displayName,
      supplierCode: erpSupplierMaster.code,
      employeeFirstName: schema.employees.firstName,
      employeeLastName: schema.employees.lastName,
      employeeCode: schema.employees.code,
      factorySupplierName: factorySupplierMaster.displayName,
      customerName: schema.customers.legalName,
      customerId: schema.voucherEntries.customerId,
    })
    .from(schema.voucherEntries)
    .leftJoin(schema.ledgerAccounts, eq(schema.voucherEntries.ledgerAccountId, schema.ledgerAccounts.id))
    .leftJoin(schema.bankAccounts, eq(schema.voucherEntries.bankAccountId, schema.bankAccounts.id))
    .leftJoin(schema.fixedAssets, eq(schema.voucherEntries.fixedAssetId, schema.fixedAssets.id))
    .leftJoin(erpSupplierMaster, erpSupplierMasterJoin)
    .leftJoin(schema.employees, eq(schema.voucherEntries.employeeId, schema.employees.id))
    .leftJoin(factorySupplierMaster, factorySupplierMasterJoin)
    .leftJoin(schema.customers, eq(schema.voucherEntries.customerId, schema.customers.id))
    .where(eq(schema.voucherEntries.voucherId, voucherId))
    .orderBy(schema.voucherEntries.id);

  return entries.map((entry) => {
    const employeeName =
      entry.employeeFirstName && entry.employeeLastName ? `${entry.employeeFirstName} ${entry.employeeLastName}` : null;
    return {
      ...entry,
      accountName:
        entry.accountName ||
        entry.bankAccountName ||
        entry.fixedAssetName ||
        entry.supplierName ||
        entry.factorySupplierName ||
        employeeName ||
        entry.customerName ||
        "Unknown Account",
      accountCode:
        entry.accountCode ||
        entry.bankAccountCode ||
        entry.fixedAssetCode ||
        entry.supplierCode ||
        entry.employeeCode ||
        "-",
    };
  });
}
