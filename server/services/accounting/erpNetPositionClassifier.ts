import { db } from "../../db";
import { readLedgerClassificationNames } from "./ledgerRoleIdentity";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import {
  classifyEquityAccounts,
  getAccountNetBalance,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { companyHasRule, companyRules } from "../company-rules/companyRuleRegistry";
import { readGcLshiLedgerAccounts } from "../stats/gcLshiMovement";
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

/** Ledger reads the classifier depends on; tests replace them with vi.spyOn. */
export const erpNetPositionReads = {
  readGcLshiLedgerAccounts,
  readRoleNames: (companyId: number) => readLedgerClassificationNames(db, companyId),
};

/** Whether the supplier migration clearing account counts; companies with their own bridge leave it out. */
function showsSupplierClearing(companyId: number, companyType: string | null | undefined) {
  const ownBridge = (["beira_stock_history", "mali_booked_rent", "zambia_profit_bridge"] as const).some((rule) =>
    companyHasRule(companyId, rule)
  );
  return !ownBridge && showsErpPositionComparison({ companyType, specialRules: companyRules(companyId) });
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
  const {
    companyId,
    companyType,
    toDate,
    companyAccounts: rawCompanyAccounts,
    accountBalances,
    customerLedgerIds,
    report,
  } = input;
  const roleNames = await erpNetPositionReads.readRoleNames(companyId);
  const companyAccounts = rawCompanyAccounts.map((account) =>
    roleNames.has(account.id) ? { ...account, classificationName: roleNames.get(account.id) } : account
  );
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
  const isGcManagement = companyType === "erp" && companyHasRule(companyId, "gc_lshi_position");
  const gcAccounts = isGcManagement ? await erpNetPositionReads.readGcLshiLedgerAccounts(companyId) : [];
  const gcAccountIds = new Set(gcAccounts.map((a) => a.id));
  const classified = classifyNetPositionAccounts(
    accountsForClassify.filter((a) => !gcAccountIds.has(a.id) && (!retailStock || !retailStock.accountIds.has(a.id))),
    accountBalances,
    {
      ...classifyOptionsFor(isSupplierPartner, ledgerStock),
      includeSupplierMigrationClearing: showsSupplierClearing(companyId, companyType),
    }
  );
  // Use the Accounts opening and all posted movement through the snapshot date.
  // Period reports subtract the opening snapshot separately.
  if (isGcManagement) {
    const account = companyAccounts.find((a) => gcAccountIds.has(a.id));
    if (gcAccounts.length !== 1 || !account) throw new Error("GC–LSHI ledger could not be uniquely verified");
    const net = roundCents(getAccountNetBalance(account, accountBalances));
    if (!Number.isFinite(net)) throw new Error("GC–LSHI balance is unavailable");
    if (net !== 0) {
      const value = Math.abs(net);
      const line = {
        id: account.id,
        name: "GC–LSHI Movement",
        code: "REPORT_GC_LSHI",
        category: "Intercompany",
        value,
      };
      const key = net > 0 ? "asset_Intercompany" : "liability_Intercompany";
      if (net > 0) {
        classified.forUsAccounts.push(line);
        classified.forUsTotal = roundCents(toMoney(classified.forUsTotal).plus(value));
      } else {
        classified.onUsAccounts.push(line);
        classified.onUsTotal = roundCents(toMoney(classified.onUsTotal).plus(value));
      }
      classified.categoryTotals[key] = roundCents(toMoney(classified.categoryTotals[key] ?? 0).plus(value));
    }
  }
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
