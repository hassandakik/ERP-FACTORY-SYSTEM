import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import {
  classifyEquityAccounts,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { GC_LSHI_MOVEMENT_COMPANY_ID, GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import { readGcLshiLedgerAccounts, readGcLshiMovement } from "../stats/gcLshiMovement";
import { getCompanyBusinessDate } from "../../lib/dateUtils";
import { roundCents, toMoney } from "../../lib/money";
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
  companyName?: string | null;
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
  const isGcManagement = companyType === "erp" && companyId === GC_LSHI_MOVEMENT_COMPANY_ID;
  const gcAccounts = isGcManagement ? await readGcLshiLedgerAccounts(companyId) : [];
  const gcAccountIds = new Set(gcAccounts.map(a => a.id));
  const classified = classifyNetPositionAccounts(
    accountsForClassify.filter(a => !gcAccountIds.has(a.id) && (!retailStock || !retailStock.accountIds.has(a.id))),
    accountBalances,
    {
      ...classifyOptionsFor(isSupplierPartner, ledgerStock),
      includeSupplierMigrationClearing: companyId !== 7 && companyId !== 9 && companyId !== 19 && showsErpPositionComparison({
        id: companyId,
        name: input.companyName,
        companyType,
      }),
    }
  );
  // GC's historic pre-cutoff balance remains excluded by the owner-approved
  // management basis; the signed, posted movement since Dec 9 is a real
  // payable. Include it once on the server for every ERP report consumer.
  const gcToday = getCompanyBusinessDate("Africa/Lubumbashi");
  const gcAsOf = toDate && toDate < gcToday ? toDate : gcToday;
  if (isGcManagement && gcAsOf >= GC_LSHI_MOVEMENT_START) {
    const accounts = gcAccounts;
    if (accounts.length !== 1) throw new Error("GC–LSHI ledger could not be uniquely verified");
    const rows = await readGcLshiMovement(companyId, accounts[0].id, gcAsOf);
    const amount = rows.length ? rows[0].netPayableUsd : 0;
    if (amount == null || !Number.isFinite(amount)) throw new Error("GC–LSHI payable is unavailable");
    if (amount !== 0) {
      // Retain the actual ledger identity for consolidation elimination.
      const category = "Intercompany";
      classified.onUsAccounts.push({ id: accounts[0].id, name: "GC–LSHI Movement", code: "REPORT_GC_LSHI", category, value: amount });
      classified.onUsTotal = roundCents(toMoney(classified.onUsTotal).plus(amount));
      classified.categoryTotals["liability_Intercompany"] = roundCents(toMoney(classified.categoryTotals["liability_Intercompany"] ?? 0).plus(amount));
    }
  }
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
