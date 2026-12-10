import {
  classifyEquityAccounts,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { readRetailNetPositionStock } from "../retail/retailNetPositionStock";
import { ledgerCarriesStock } from "./perpetualInventory/reportBasis";
import {
  classifyOptionsFor,
  isSupplierPartnerCompany,
  selectErpNetPositionAccounts,
  type NetPositionProfile,
} from "./netPositionRules";

export interface ErpNetPositionClassifyInput {
  companyId: number;
  companyType: string | null | undefined;
  toDate: string | null;
  companyAccounts: AccountLike[];
  /** Ledger-account balances from the balance engine (netPositionLedgerBalances.ts). */
  accountBalances: Map<number, AccountBalance>;
  customerLedgerIds: ReadonlySet<number>;
  report: NetPositionProfile;
}

/**
 * The one ERP net-position account pass, for every company type the generic
 * reports serve (ERP, Properties, Retail, Supplier Partner and the rest), used
 * by the live dashboard, the dated snapshot and the Excel export alike.
 *
 * It applies netPositionRules.ts (account selection and classifier options),
 * the perpetual-inventory cut-over, the Retail inventory source and the equity
 * classifier, in that order. Report-specific SQL, rental adjustments, OTW, FX,
 * accumulation, rounding and output stay with the callers; no posted
 * accounting data is changed.
 *
 * Before audit 3.8 this was four copies (one "standard" path and three
 * "legacy" paths, one per report) that differed only in the profile name.
 */
export async function classifyErpNetPosition(input: ErpNetPositionClassifyInput) {
  const { companyId, companyType, toDate, companyAccounts, accountBalances, customerLedgerIds, report } = input;
  const isSupplierPartner = isSupplierPartnerCompany(companyType);
  const accountsForClassify = selectErpNetPositionAccounts(companyAccounts, {
    report,
    companyId,
    isSupplierPartner,
    customerLedgerIds,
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
    classifyOptionsFor(isSupplierPartner, ledgerStock)
  );
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
