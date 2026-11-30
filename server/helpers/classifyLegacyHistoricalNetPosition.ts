// Extracted from ./calculateNetPositionAsOf.ts to preserve the non-opted-in report path.
import {
  classifyEquityAccounts,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../netPositionHelper";
import { isExcludedFromCompany12ManagementReports } from "../lib/payrollOverpaymentReporting";
import { readRetailNetPositionStock } from "../services/retail/retailNetPositionStock";
import { ledgerCarriesStock } from "../services/accounting/perpetualInventory/reportBasis";
import type { NetPositionParties } from "../services/accounting/balances/netPositionParties";

export async function classifyLegacyHistoricalNetPosition({
  companyId,
  companyType,
  toDate,
  companyAccounts,
  accountBalances,
  parties,
}: {
  companyId: number;
  companyType: string | null | undefined;
  toDate: string | null;
  companyAccounts: AccountLike[];
  accountBalances: Map<number, AccountBalance>;
  parties: Pick<NetPositionParties, "customerLedgerIds">;
}) {
  const isSupplierPartner = companyType === "supplier_partner";
  const shouldIncludeSuppliers = true;
  const accountsForClassify = (
    isSupplierPartner
      ? companyAccounts.filter(
          (a) =>
            a.accountType === "Cash" ||
            a.accountType === "Loan" ||
            a.accountType === "Loans" ||
            a.subType === "sp_payable" ||
            a.subType === "sp_hadi_intercompany"
        )
      : companyAccounts.filter((a) => a.subType !== "sp_stock" && a.subType !== "sp_cost_clearing")
  ).filter((a) => !parties.customerLedgerIds.has(a.id) && !isExcludedFromCompany12ManagementReports(companyId, a));
  // Perpetual inventory (wave 8.5): from the cut-over the ledger carries the stock.
  const ledgerStock = !isSupplierPartner && (await ledgerCarriesStock(companyId, toDate));
  const retailStock = await readRetailNetPositionStock(
    companyId,
    companyType,
    toDate,
    accountsForClassify,
    accountBalances
  );
  const classified = classifyNetPositionAccounts(
    retailStock ? accountsForClassify.filter((a) => !retailStock.accountIds.has(a.id)) : accountsForClassify,
    accountBalances,
    {
      includeSupplierTypeAccounts: shouldIncludeSuppliers,
      ledgerStockAccounts: ledgerStock,
    }
  );
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
