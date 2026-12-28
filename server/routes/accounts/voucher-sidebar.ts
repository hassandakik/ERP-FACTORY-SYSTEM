/**
 * accountRoutes: AccountVoucherSidebar endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { roundCents, toMoney } from "../../lib/money";
import { loadVoucherSidebarSources } from "./loadVoucherSidebarSources";
import { selectVoucherSidebarAccounts } from "./selectVoucherSidebarAccounts";
import { foldVoucherSidebarBalances } from "./foldVoucherSidebarBalances";

export function registerAccountVoucherSidebarRoutes(app: Express) {
  app.get("/api/accounts/voucher-sidebar", requireAuth, async (req, res) => {
    try {
      const voucherSidebarSourcesResult = await loadVoucherSidebarSources(req, res);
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
        factorySupplierBalances,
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
          // Debit positive like every other account here: an employee we owe is negative.
          // The opening follows employees.opening_balance_side (null → Cr).
          const netBalance = (openingBalanceSide === "Dr" ? openingBalance : openingBalance.negated())
            .plus(movements.debits)
            .minus(movements.credits);

          return {
            id: employee.id,
            accountId: employee.id,
            type: "employee",
            code: employee.code,
            name: `${employee.firstName} ${employee.lastName}`,
            balance: roundCents(netBalance),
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
        // Factory Suppliers — only included for factory companies. The balance is the
        // ledger's (debit positive), the same figure as the supplier's own page, so a
        // journal line on the supplier moves it by exactly the line's amount.
        ...fSuppliers.map((supplier) => ({
          id: supplier.id,
          type: "factorySupplier",
          name: supplier.name,
          code: String(supplier.id),
          balance: factorySupplierBalances.get(supplier.id) ?? 0,
        })),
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

      res.json(accounts);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
