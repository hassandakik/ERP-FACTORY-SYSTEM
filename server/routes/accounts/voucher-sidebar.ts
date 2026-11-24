/**
 * accountRoutes: AccountVoucherSidebar endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { sumMoney, toMoney } from "../../lib/money";
import { createVoucherSidebarCache } from "./createVoucherSidebarCache";
import { loadVoucherSidebarSources } from "./loadVoucherSidebarSources";
import { selectVoucherSidebarAccounts } from "./selectVoucherSidebarAccounts";
import { foldVoucherSidebarBalances } from "./foldVoucherSidebarBalances";

export function registerAccountVoucherSidebarRoutes(app: Express) {
  const voucherSidebarCacheResult = createVoucherSidebarCache();
  const { _vsBCache } = voucherSidebarCacheResult;

  app.get("/api/accounts/voucher-sidebar", requireAuth, async (req, res) => {
    try {
      const voucherSidebarSourcesResult = await loadVoucherSidebarSources({ _vsBCache }, req, res);
      if (voucherSidebarSourcesResult.done) return voucherSidebarSourcesResult.value;
      const {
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
      } = voucherSidebarSourcesResult;
      const voucherSidebarAccountsResult = await selectVoucherSidebarAccounts({
        ledgersRaw,
        allSuppliers,
        companyId,
        employees,
      });
      const { ledgers, suppliers, employeeOpeningSides, supplierOpeningSides } = voucherSidebarAccountsResult;

      const voucherSidebarBalancesResult = foldVoucherSidebarBalances({ ledgerMovementRows, movementRows });
      const {
        ZERO,
        NO_MOVEMENT,
        ledgerBalances,
        bankBalances,
        assetBalances,
        supplierBalances,
        employeeBalances,
        factorySupplierBalances,
        calculateSignedBalance,
      } = voucherSidebarBalancesResult;

      // Build simplified account array for sidebar
      const accounts = [
        // Bank accounts
        ...banks.map((account) => {
          const movements = bankBalances.get(account.id) || NO_MOVEMENT;
          const balance = calculateSignedBalance(
            account.openingBalance || "0",
            account.openingBalanceSide,
            movements.debits,
            movements.credits
          );

          return {
            id: account.id,
            type: "bank",
            name: account.name,
            code: account.code,
            balance,
          };
        }),
        ...employees.map((employee) => {
          const movements = employeeBalances.get(employee.id) || NO_MOVEMENT;
          const openingBalance = toMoney(employee.openingBalance);
          const openingBalanceSide = employeeOpeningSides.get(employee.id) ?? "Cr";
          // Employee accounts are liability (Cr-normal): credits increase balance, debits decrease it.
          // Positive netBalance = Cr (we owe them, the normal state). The opening
          // follows employees.opening_balance_side (null → Cr).
          // This matches the payroll page's currentBalance convention.
          const netBalance = (openingBalanceSide === "Dr" ? openingBalance.negated() : openingBalance)
            .plus(movements.credits)
            .minus(movements.debits);
          const balanceSide = netBalance.greaterThanOrEqualTo(0) ? "Cr" : "Dr";

          return {
            id: `employee-${employee.id}`,
            accountId: employee.id,
            type: "employee",
            code: employee.code,
            name: `${employee.firstName} ${employee.lastName}`,
            balance: netBalance.abs().toFixed(2),
            balanceSide,
            openingBalance: openingBalance.toNumber(),
            openingBalanceSide,
            active: employee.active,
            parentId: null,
          };
        }),
        // Ledger accounts — all included (customer mirror ledgers appear alongside the customer entry)
        ...ledgers.map((account) => {
          const movements = ledgerBalances.get(account.id) || NO_MOVEMENT;
          const signedLedgerBalance = calculateSignedBalance(
            account.openingBalance || "0",
            account.openingBalanceSide,
            movements.debits,
            movements.credits
          );
          const isGoldenCoastSalesCash =
            currentCompany?.companyType === "supplier_partner" &&
            account.subType === "sp_payable" &&
            (account.name || "").trim().toLowerCase() === "gc sales cash";
          // Golden Coast Net Position deliberately shows its credit-normal sales
          // settlement ledger as cash under What We Have. Keep the journal picker
          // on that same presentation sign: positive means the displayed GC cash
          // available, so CR lowers it and DR raises it in the user's journal UI.
          const balance = isGoldenCoastSalesCash ? -signedLedgerBalance : signedLedgerBalance;

          return {
            id: account.id,
            type: "ledger",
            name: account.name,
            code: account.code,
            balance,
          };
        }),
        // Customers are selectable in the journal form, so they must also be
        // present in the balance source used by "New Bal". Previously the client
        // could select a customer while this endpoint omitted customers entirely,
        // causing getAccountBalance() to fall back to 0 and making "New Bal" show
        // only the voucher amount. Use the same canonical customer-balance query as
        // /api/customers/stats and preserve its Dr-positive / Cr-negative sign.
        ...customersWithBalances.map((customer) => {
          const amount = Number(customer.balance || 0);
          const balance = customer.balanceSide === "Cr" ? -amount : amount;

          return {
            id: customer.id,
            type: "customer",
            name: customer.legalName,
            code: customer.code,
            balance,
          };
        }),
        // ERP Suppliers — only included for ERP companies (factory and properties use different account structures).
        // Child companies additionally omit suppliers with no activity in this company.
        ...suppliers
          .filter((supplier) => !isChildCompany || supplierBalances.has(supplier.id))
          .map((supplier) => {
            const transactionBalance = supplierBalances.get(supplier.id) || ZERO;
            const openingAmount = isChildCompany ? ZERO : toMoney(supplier.openingBalance);
            // Cr positive here (we owe them); the opening follows
            // suppliers.opening_balance_side (null → Cr). Negate so a credit
            // balance is negative in the signed system.
            const openingBalance =
              supplierOpeningSides.get(supplier.id) === "Dr" ? openingAmount.negated() : openingAmount;
            const balance = openingBalance.plus(transactionBalance).negated().toNumber();

            return {
              id: supplier.id,
              type: "supplier",
              name: supplier.legalName,
              code: supplier.code,
              balance,
            };
          }),
        // Factory Suppliers — only included for factory companies
        // Balance computed from factory tables (containers + payments) for accuracy,
        // matching the computeStats formula: includes freight, voucher payments, broker aggregation.
        ...fSuppliers.map((supplier) => {
          const openingBalance = toMoney(supplier.openingBalance);

          // Collect all supplier IDs to aggregate (the supplier itself + any children brokered through it)
          const linkedChildIds = fSuppliers.filter((s) => s.parentId === supplier.id).map((s) => s.id);
          const aggregateIds = [supplier.id, ...linkedChildIds];

          // Container value: sum((actualReceivedKg || totalKg) * ratePerKg + freight) * fxRateToUsd
          const supplierContainers = fContainers.filter(
            (c) => c.supplierId != null && aggregateIds.includes(c.supplierId)
          );
          const containerValueUsd = sumMoney(
            supplierContainers.map((c) => {
              const kg = toMoney(c.actualReceivedKg || c.totalKg);
              const fx = toMoney(c.fxRateToUsd || "1");
              return kg.times(toMoney(c.ratePerKg)).plus(toMoney(c.freight)).times(fx);
            })
          );

          // Commission owed to this supplier as broker (exclude containers where they're also the main supplier)
          const brokerContainers = fContainers.filter(
            (c) =>
              c.commissionSupplierId === supplier.id &&
              (c.supplierId == null || !aggregateIds.includes(c.supplierId)) &&
              toMoney(c.commissionAmount).greaterThan(0)
          );
          const commissionValueUsd = sumMoney(
            brokerContainers.map((c) => {
              const commAmt = toMoney(c.commissionAmount);
              const commCurr = c.commissionCurrencyCode || c.currencyCode || "USD";
              return commCurr === "USD" ? commAmt : commAmt.times(toMoney(c.fxRateToUsd || "1"));
            })
          );

          // Total paid via factorySupplierPayments (in USD) — aggregated across all linked IDs
          const supplierPayments = fPayments.filter((p) => aggregateIds.includes(p.supplierId));
          const totalPaidUsd = sumMoney(supplierPayments.map((p) => p.amountUsd));

          // Total paid via non-FACTORY-PAY-* ERP voucher entries (aggregated across linked IDs)
          const voucherPaidUsd = sumMoney(aggregateIds.map((sid) => factorySupplierBalances.get(sid)));

          // Outstanding balance (positive = we owe them). Negate for sidebar convention (negative = payable/red)
          const outstandingUsd = openingBalance
            .plus(containerValueUsd)
            .plus(commissionValueUsd)
            .minus(totalPaidUsd)
            .minus(voucherPaidUsd);
          const balance = outstandingUsd.negated().toNumber();

          return {
            id: supplier.id,
            type: "factorySupplier",
            name: supplier.name,
            code: String(supplier.id),
            balance,
          };
        }),
        // Fixed Assets
        ...assets.map((asset) => {
          const movements = assetBalances.get(asset.id) || NO_MOVEMENT;
          const balance = calculateSignedBalance(
            asset.openingBalance || "0",
            "Dr", // Fixed assets are always debit balance
            movements.debits,
            movements.credits
          );

          return {
            id: asset.id,
            type: "fixedAsset",
            name: asset.name,
            code: asset.code,
            balance,
          };
        }),
      ];

      _vsBCache.set(companyId, { data: accounts, expiresAt: Date.now() + 30_000 });
      if (_vsBCache.size > 100) {
        const now = Date.now();
        for (const [k, v] of _vsBCache) {
          if (now >= v.expiresAt) _vsBCache.delete(k);
        }
      }
      res.json(accounts);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
