// Extracted from ./computeNetPositionFigures.ts to preserve the non-opted-in report path.
import {
  classifyEquityAccounts,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { readRetailNetPositionStock } from "../../services/retail/retailNetPositionStock";
import { ledgerCarriesStock } from "../../services/accounting/perpetualInventory/reportBasis";
import { selectErpNetPositionAccounts } from "../../services/accounting/erpNetPositionAccountPolicy";
import { ERP_NET_POSITION_INCLUDES_SUPPLIERS } from "../../services/accounting/erpNetPositionPartyOptions";
import type { NetPositionParties } from "../../services/accounting/balances/netPositionParties";

export async function classifyLegacyExcelNetPosition({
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
  const accountsForClassify = selectErpNetPositionAccounts(companyAccounts, {
    report: "excel",
    companyId,
    isSupplierPartner,
    customerLedgerIds: parties.customerLedgerIds,
  });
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
      includeSupplierTypeAccounts: ERP_NET_POSITION_INCLUDES_SUPPLIERS,
      ledgerStockAccounts: ledgerStock,
    }
  );
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
