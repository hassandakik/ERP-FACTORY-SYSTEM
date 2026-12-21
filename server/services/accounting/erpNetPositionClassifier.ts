import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import {
  classifyEquityAccounts,
  getAccountNetBalance,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { GC_LSHI_MOVEMENT_COMPANY_ID } from "@shared/gcLshiMovement";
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
  /** Replaces the database reads, e.g. with fixtures; each reader left out reads the database. */
  readers?: Partial<ErpNetPositionReaders>;
}

/** The database reads the classifier makes beyond the balances it is given. */
export interface ErpNetPositionReaders {
  readGcLshiLedgerAccounts: (companyId: number) => Promise<ReadonlyArray<{ id: number }>>;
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
  const readers: ErpNetPositionReaders = { readGcLshiLedgerAccounts, ...input.readers };
  const gcAccounts = isGcManagement ? await readers.readGcLshiLedgerAccounts(companyId) : [];
  const gcAccountIds = new Set(gcAccounts.map((a) => a.id));
  const classified = classifyNetPositionAccounts(
    accountsForClassify.filter((a) => !gcAccountIds.has(a.id) && (!retailStock || !retailStock.accountIds.has(a.id))),
    accountBalances,
    {
      ...classifyOptionsFor(isSupplierPartner, ledgerStock),
      includeSupplierMigrationClearing:
        companyId !== 7 &&
        companyId !== 9 &&
        companyId !== 19 &&
        showsErpPositionComparison({
          id: companyId,
          name: input.companyName,
          companyType,
        }),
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
