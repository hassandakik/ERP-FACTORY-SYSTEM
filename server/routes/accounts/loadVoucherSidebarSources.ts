// Extracted from ./voucher-sidebar.ts
import { db } from "../../db";
import { storage } from "../../storage";
import { loadErpVoucherSidebarAccounts } from "../../services/accounting/loadErpVoucherSidebarAccounts";
import { getCustomersWithBalances } from "../../services/customers/customerBalanceQuery";
import {
  vouchers,
  voucherEntries,
  ledgerAccounts,
  factorySuppliers,
  factoryContainers,
  factorySupplierPayments,
} from "@shared/schema";
import { eq, and, sql, isNull, isNotNull, notInArray, or } from "drizzle-orm";
import type { Request, Response } from "express";
import type { createVoucherSidebarCache } from "./createVoucherSidebarCache";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function loadVoucherSidebarSources(
  { _vsBCache }: Pick<ReturnType<typeof createVoucherSidebarCache>, "_vsBCache">,
  req: Request,
  res: Response
) {
  if (!req.session.currentCompanyId) {
    return { done: true as const, value: sendNoCompanySelected(res) };
  }

  const companyId = req.session.currentCompanyId;

  const company = await storage.getCompanyById(companyId);
  // Financial entry forms must read current posted balances, not a stale
  // sidebar snapshot. ERP uses the same attribution and openings as statements.
  if (company && (!company.companyType || company.companyType === "erp")) {
    res.setHeader("Cache-Control", "no-store");
    return { done: true as const, value: res.json(await loadErpVoucherSidebarAccounts(companyId)) };
  }

  // Retain the legacy cache only for non-ERP company-specific views.
  const _vsCached = _vsBCache.get(companyId);
  if (_vsCached && Date.now() < _vsCached.expiresAt) {
    return { done: true as const, value: res.json(_vsCached.data) };
  }

  // Resolve the selected company and the small set of vouchers that must
  // never affect balances in parallel. The voucher-entry RLS policy already
  // enforces tenant/authorized-company visibility, so the ledger aggregate
  // can avoid rejoining vouchers for every entry below.
  const [currentCompany, excludedLedgerVouchers] = await Promise.all([
    Promise.resolve(company),
    db
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(or(eq(vouchers.optional, true), isNotNull(vouchers.deletedAt))),
  ]);
  const parentCompanyId = currentCompany?.parentCompanyId || companyId;
  const isChildCompany = companyId !== parentCompanyId;
  const excludedLedgerVoucherIds = excludedLedgerVouchers.map((voucher) => voucher.id);

  const isFactoryCompany = currentCompany?.companyType === "factory";
  const isPropertiesCompany = currentCompany?.companyType === "properties";

  // Phase 2: all independent fetches in parallel.
  //
  // IMPORTANT: ledger balances are scoped by ledger-account ownership, not
  // voucher ownership. Migrated/intercompany vouchers may legitimately keep
  // their original voucher.company_id while their ledger entry points at an
  // account now owned by the selected company. Net Position already uses this
  // rule; the voucher sidebar must use the same source or journal previews can
  // show the exact opposite running balance from the balance sheet.
  const [
    ledgersRaw,
    banks,
    assets,
    employees,
    customersWithBalances,
    allSuppliers,
    fSuppliers,
    fContainers,
    fPayments,
    movementRows,
    ledgerMovementRows,
  ] = await Promise.all([
    storage.getAllLedgerAccounts(companyId, true), // include hidden so cash/loan/bank accounts appear in pickers
    storage.getAllBankAccounts(companyId),
    storage.getAllFixedAssets(companyId),
    storage.getAllEmployees(companyId),
    getCustomersWithBalances(companyId),
    isFactoryCompany || isPropertiesCompany ? Promise.resolve([]) : storage.getAllSuppliers(),
    isFactoryCompany
      ? db
          .select()
          .from(factorySuppliers)
          .where(eq(factorySuppliers.companyId, companyId))
          .orderBy(factorySuppliers.name)
      : Promise.resolve([]),
    isFactoryCompany
      ? db.select().from(factoryContainers).where(eq(factoryContainers.companyId, companyId))
      : Promise.resolve([]),
    isFactoryCompany
      ? db.select().from(factorySupplierPayments).where(eq(factorySupplierPayments.companyId, companyId))
      : Promise.resolve([]),
    // The sidebar only needs account totals. Aggregate company-scoped
    // non-ledger movements in PostgreSQL instead of materializing the full
    // voucher-entry history in Node on every cold-cache read.
    db
      .select({
        bankAccountId: voucherEntries.bankAccountId,
        fixedAssetId: voucherEntries.fixedAssetId,
        supplierId: voucherEntries.supplierId,
        employeeId: voucherEntries.employeeId,
        factorySupplierId: voucherEntries.factorySupplierId,
        debits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS numeric)), 0)`,
        credits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS numeric)), 0)`,
        // ERP supplier movement: every line nets credit − debit (a line
        // carrying both is netted, not dropped).
        supplierNet: sql<string>`COALESCE(SUM(
              CASE
                WHEN ${voucherEntries.supplierId} IS NOT NULL
                THEN CAST(${voucherEntries.creditAmount} AS numeric) - CAST(${voucherEntries.debitAmount} AS numeric)
                ELSE 0
              END
            ), 0)`,
        factorySupplierVoucherPaidUsd: sql<string>`COALESCE(SUM(
              CASE
                WHEN ${voucherEntries.factorySupplierId} IS NOT NULL
                  AND COALESCE(${vouchers.voucherNumber}, '') NOT LIKE 'FACTORY-PAY-%'
                  AND CAST(${voucherEntries.debitAmount} AS numeric) > 0
                THEN CASE
                  -- A normalized entry already holds its USD base; only a legacy
                  -- foreign-currency entry is converted from the voucher's rate.
                  WHEN ${voucherEntries.transactionCurrency} IS NOT NULL AND ${voucherEntries.transactionCurrency} <> ''
                    AND ${voucherEntries.baseDebitAmount} IS NOT NULL AND ${voucherEntries.baseCreditAmount} IS NOT NULL
                    THEN CAST(${voucherEntries.baseDebitAmount} AS numeric)
                  WHEN COALESCE(${vouchers.currency}, 'USD') = 'USD'
                    THEN CAST(${voucherEntries.debitAmount} AS numeric)
                  ELSE CAST(${voucherEntries.debitAmount} AS numeric) /
                    CASE
                      WHEN COALESCE(CAST(${vouchers.exchangeRate} AS numeric), 0) = 0 THEN 1
                      ELSE CAST(${vouchers.exchangeRate} AS numeric)
                    END
                END
                ELSE 0
              END
            ), 0)`,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
      .where(
        and(
          eq(voucherEntries.companyId, companyId),
          eq(vouchers.companyId, companyId),
          eq(vouchers.optional, false),
          isNull(vouchers.deletedAt)
        )
      )
      .groupBy(
        voucherEntries.bankAccountId,
        voucherEntries.fixedAssetId,
        voucherEntries.supplierId,
        voucherEntries.employeeId,
        voucherEntries.factorySupplierId
      ),
    // Ledger balances intentionally follow ledger-account ownership rather
    // than voucher ownership. voucher_entries RLS already validates the
    // parent voucher's tenant scope; joining vouchers again made PostgreSQL
    // repeat that lookup for every ledger row. Exclude the small optional /
    // deleted set by id instead, preserving balance semantics without the
    // duplicate RLS-backed voucher join.
    db
      .select({
        ledgerAccountId: voucherEntries.ledgerAccountId,
        debits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS numeric)), 0)`,
        credits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS numeric)), 0)`,
      })
      .from(voucherEntries)
      .innerJoin(ledgerAccounts, eq(voucherEntries.ledgerAccountId, ledgerAccounts.id))
      .where(
        excludedLedgerVoucherIds.length > 0
          ? and(
              eq(ledgerAccounts.companyId, companyId),
              // Ordinary sidebar requests are pinned to the active company;
              // make that already-enforced RLS scope planner-visible so the
              // voucher-entry company index can prune before aggregation.
              eq(voucherEntries.companyId, companyId),
              notInArray(voucherEntries.voucherId, excludedLedgerVoucherIds)
            )
          : and(eq(ledgerAccounts.companyId, companyId), eq(voucherEntries.companyId, companyId))
      )
      .groupBy(voucherEntries.ledgerAccountId),
  ]);
  return {
    done: false as const,
    companyId,
    currentCompany,
    isChildCompany,
    ledgersRaw,
    banks,
    assets,
    employees,
    customersWithBalances,
    allSuppliers,
    fSuppliers,
    fContainers,
    fPayments,
    movementRows,
    ledgerMovementRows,
  };
}
