/**
 * Shared helper: calculate the ERP net position as of a specific date.
 *
 * Returns the four summary values PLUS a full breakdown of every line item
 * on both sides (What We Have / What We Owe) so callers can build detailed
 * per-month sheets.
 */

import { storage } from "../storage";
import { readCanonicalErpNetPosition } from "./readCanonicalErpNetPosition";
import { round2 } from "../netPositionHelper";
import { resolveErpNetPositionStock } from "../services/accounting/erpNetPositionStockSource";
import { readErpNetPositionOtw } from "../services/accounting/erp-net-position-otw/erpNetPositionOtw";
import { loadNetPositionParties, type NotInLedgerSection } from "../services/accounting/balances/netPositionParties";
import { loadNetPositionLedgerBalances } from "../services/accounting/balances/netPositionLedgerBalances";
import { erpNetPositionPartyOptions, isSupplierPartnerCompany } from "../services/accounting/netPositionRules";
import { classifyErpNetPosition } from "../services/accounting/erpNetPositionClassifier";

export interface NetPositionLineItem {
  label: string;
  value: number;
  category: string;
  side: "forUs" | "onUs";
}

export interface NetPositionSnapshot {
  forUsTotal: number;
  onUsTotal: number;
  netPosition: number;
  netPositionLabel: string;
  forUsLines: NetPositionLineItem[];
  onUsLines: NetPositionLineItem[];
  /** Amounts not yet in the ledger: shown separately, never part of the totals (wave 10). */
  notInLedger?: NotInLedgerSection;
}

export async function calculateNetPositionAsOf(
  companyId: number,
  toDate: string // YYYY-MM-DD
): Promise<NetPositionSnapshot> {
  const companyRow = await storage.getCompanyById(companyId);
  if (companyRow?.companyType === "erp") return canonicalSnapshot(companyId, toDate);
  const companyAccounts = await storage.getAllLedgerAccounts(companyId, true);
  const isSupplierPartner = isSupplierPartnerCompany(companyRow?.companyType);

  // Ledger accounts from the balance engine as of toDate; customers, suppliers
  // and employees from its party balances (supplier-partner companies exclude
  // customers by design).
  const [accountBalances, parties] = await Promise.all([
    loadNetPositionLedgerBalances(companyId, toDate),
    loadNetPositionParties(companyId, erpNetPositionPartyOptions("historical", toDate, isSupplierPartner)),
  ]);

  // netPositionRules.ts, "historical" profile: SP keeps cash, loans, payable
  // and the HADI transfer receivable; linked customer ledgers stay excluded.
  const { classified, equity, ledgerStock, retailStock } = await classifyErpNetPosition({
    companyId,
    companyType: companyRow?.companyType,
    companyName: companyRow?.name,
    toDate,
    companyAccounts,
    accountBalances,
    customerLedgerIds: parties.customerLedgerIds,
    report: "historical",
  });

  let forUsTotal = classified.forUsTotal;
  let onUsTotal = classified.onUsTotal;

  const forUsLines: NetPositionLineItem[] = buildForUsLines(classified);
  const onUsLines: NetPositionLineItem[] = classified.onUsAccounts.map((a) => ({
    label: a.name,
    value: round2(a.value),
    category: a.category,
    side: "onUs",
  }));

  // ── Customers, suppliers, employees and bank accounts (balance engine) ──
  for (const line of parties.forUs) {
    const label = line.partyKind === "supplier" ? `Supplier Credit: ${line.name}` : line.name;
    const category = line.partyKind === "supplier" ? "Supplier Credits" : line.category;
    forUsLines.push({ label, value: line.value, category, side: "forUs" });
  }
  let supplierTotal = 0;
  for (const line of parties.onUs) {
    if (line.partyKind === "supplier") {
      supplierTotal = round2(supplierTotal + line.value);
      continue;
    }
    onUsLines.push({ label: line.name, value: line.value, category: line.category, side: "onUs" });
  }
  if (supplierTotal > 0) {
    onUsLines.push({ label: "Supplier Payables", value: supplierTotal, category: "Payables", side: "onUs" });
  }
  forUsTotal += parties.forUsTotal;
  onUsTotal += parties.onUsTotal;

  // ── Stock on floor ────────────────────────────────────────────────────
  // Wave 11: the one stock valuation (stockValuation): SUM(total_value) as of
  // the date over the company's non-deleted locations, active or inactive,
  // bale mirror left out. Negative stock does not subtract (owner decision);
  // its provisional value is reported by the valuation, not netted here.
  const stock = await resolveErpNetPositionStock(companyId, toDate, ledgerStock, retailStock);
  const stockFloorTotal = round2(stock.value);
  if (stockFloorTotal !== 0) {
    forUsTotal += stockFloorTotal;
    forUsLines.push({
      label: "Stock In Hand (Inventory)",
      value: stockFloorTotal,
      category: "Inventory",
      side: "forUs",
    });
  }

  // ── Stock OTW ─────────────────────────────────────────────────────────
  // SP companies track OTW via their sp_goods_otw ledger account ("Goods On The Way"),
  // so we skip the containers-based calculation to avoid double-counting.
  // From the cut-over, Goods in Transit in the ledger carries the containers on the way.
  const { value: otwTotal } = await readErpNetPositionOtw({
    companyId,
    asOf: toDate,
    report: "historical",
    ledgerStock,
    isSupplierPartner,
  });
  if (otwTotal !== 0) {
    forUsTotal += otwTotal;
    forUsLines.push({ label: "Stock On The Way (OTW)", value: otwTotal, category: "In Transit", side: "forUs" });
  }

  forUsTotal = round2(forUsTotal);
  onUsTotal = round2(onUsTotal);
  const equityContribution = isSupplierPartner ? equity.total : 0;
  const netPosition = round2(forUsTotal - onUsTotal + equityContribution);

  return {
    forUsTotal,
    onUsTotal,
    netPosition,
    netPositionLabel: netPosition >= 0 ? "We Have More" : "We Owe More",
    forUsLines,
    onUsLines,
    notInLedger: parties.notInLedger,
  };
}

function buildForUsLines(classified: import("../netPositionHelperModel").ClassifyResult): NetPositionLineItem[] {
  return classified.forUsAccounts.map((a) => ({
    label: a.name,
    value: round2(a.value),
    category: a.category,
    side: "forUs",
  }));
}

async function canonicalSnapshot(companyId: number, toDate: string): Promise<NetPositionSnapshot> {
  const report = await readCanonicalErpNetPosition(companyId, toDate);
  return {
    forUsTotal: report.forUs.total,
    onUsTotal: report.onUs.total,
    netPosition: report.netPosition,
    netPositionLabel: report.netPositionLabel,
    forUsLines: report.forUs.accounts.map((row) => ({
      label: row.name,
      value: row.value,
      category: row.category,
      side: "forUs",
    })),
    onUsLines: report.onUs.accounts.map((row) => ({
      label: row.name,
      value: row.value,
      category: row.category,
      side: "onUs",
    })),
    notInLedger: report.notInLedger,
  };
}
