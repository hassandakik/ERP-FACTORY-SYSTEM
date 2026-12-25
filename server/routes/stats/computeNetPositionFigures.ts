// Extracted from ./buildNetPositionExcel.ts
import { erpNetPositionPartyOptions, isSupplierPartnerCompany } from "../../services/accounting/netPositionRules";
import { classifyErpNetPosition } from "../../services/accounting/erpNetPositionClassifier";
import { loadNetPositionLedgerBalances } from "../../services/accounting/balances/netPositionLedgerBalances";
import type { Request, Response } from "express";
import { storage } from "../../storage";
import { readCanonicalErpPositionPeriod } from "../../helpers/readCanonicalErpNetPosition";
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import { loadNetPositionParties } from "../../services/accounting/balances/netPositionParties";
import { resolveErpNetPositionStock } from "../../services/accounting/erpNetPositionStockSource";
import { readErpNetPositionOtw } from "../../services/accounting/erp-net-position-otw/erpNetPositionOtw";
import { groupErpNetPositionTransit } from "../../services/accounting/groupErpNetPositionTransit";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function computeNetPositionFigures(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return missingCompanyResponse(res);
  // Cumulative "as of" date — same approach as /api/stats/net-profit
  const { company, toDate, fromDate, companyName } = await loadCompanyName(req, companyId);
  // ERP exports use the same snapshot and date-range difference as the screen.
  // Non-ERP profiles keep their existing distinct accounting policies.
  if (company?.companyType === "erp") {
    const end = toDate ?? (fromDate ? await companyBusinessDate(companyId) : null);
    const report = await readCanonicalErpPositionPeriod(companyId, fromDate, end);
    return {
      done: false as const,
      companyId,
      companyName,
      fromDate,
      toDate: end,
      periodMovement: Boolean(fromDate),
      parties: { notInLedger: report.notInLedger },
      forUsTotal: report.forUs.total,
      onUsTotal: report.onUs.total,
      forUsAccounts: report.forUs.accounts,
      onUsAccounts: report.onUs.accounts,
      equityContribution: 0,
    };
  }

  // ── 1. Accounts & voucher entries (cumulative up to toDate) ──────────
  const companyAccounts = await storage.getAllLedgerAccounts(companyId, true);

  // Ledger accounts: the balance engine's ledger rows as of toDate (historical
  // USD base, effective-date basis, this company's own live vouchers on its
  // own accounts).
  const accountBalances = await loadNetPositionLedgerBalances(companyId, toDate);

  // ── 2. Classify accounts (netPositionRules.ts, "excel" profile) ──────
  // SP formula: Cash + Customer A/R + Stock (inventory) → What We Have; sp_payable and Loan/Loans → What We Owe.
  const isSupplierPartner = isSupplierPartnerCompany(company?.companyType);
  // Customers, suppliers and employees from the one balance engine (as the
  // live /api/stats/net-profit); supplier-partner companies exclude
  // customers by design. Amounts not in the ledger are listed separately.
  const parties = await loadNetPositionParties(
    companyId,
    erpNetPositionPartyOptions("excel", toDate, isSupplierPartner)
  );
  const { classified, equity, ledgerStock, retailStock } = await classifyErpNetPosition({
    companyId,
    companyType: company?.companyType,
    companyName: company?.name,
    toDate,
    companyAccounts,
    accountBalances,
    customerLedgerIds: parties.customerLedgerIds,
    report: "excel",
  });
  let forUsTotal = classified.forUsTotal;
  let onUsTotal = classified.onUsTotal;
  const forUsAccounts = [...classified.forUsAccounts];
  const onUsAccounts = [...classified.onUsAccounts];

  // ── 3. Stock In Hand — as of toDate (live without one) ───────────────
  // Wave 11: the one stock valuation (stockValuation), SUM(total_value)
  // over the company's non-deleted locations, bale mirror left out;
  // negative stock does not subtract.
  const { value: stockOnFloor } = await resolveErpNetPositionStock(companyId, toDate, ledgerStock, retailStock);
  if (retailStock ? stockOnFloor !== 0 : stockOnFloor > 0) {
    forUsTotal += stockOnFloor;
    forUsAccounts.push({
      name: "Stock In Hand (Inventory)",
      code: "COMPUTED",
      value: stockOnFloor,
      category: "Inventory",
    });
  }

  // ── 4–5. Customers, suppliers, payroll, workers and bank accounts (balance engine) ─
  // The factory_worker_advances table this export used to add (and the
  // ledger account it replaced) belong to the factory net position; the
  // ERP export now matches the live ERP net position.
  forUsAccounts.push(...parties.forUs.map(({ partyKind: _kind, partyId: _id, ...line }) => line));
  onUsAccounts.push(...parties.onUs.map(({ partyKind: _kind, partyId: _id, ...line }) => line));
  forUsTotal += parties.forUsTotal;
  onUsTotal += parties.onUsTotal;

  // ── 6. OTW containers — historical as of toDate ───────────────────────
  // Same logic as the main endpoint: use status='OFFLOADED' (not offloadDate) as the
  // authoritative indicator that a container left OTW status.
  const { value: stockOtwValue } = await readErpNetPositionOtw({
    companyId,
    asOf: toDate,
    report: "excel",
    ledgerStock,
    isSupplierPartner,
  });
  if (stockOtwValue > 0) {
    forUsTotal += stockOtwValue;
    forUsAccounts.push(otwLine(stockOtwValue));
  }

  groupErpNetPositionTransit(company?.companyType, forUsAccounts);

  const equityContribution = isSupplierPartner ? equity.total : 0;
  return {
    done: false as const,
    companyId,
    fromDate,
    toDate,
    companyName,
    parties,
    forUsTotal,
    onUsTotal,
    forUsAccounts,
    onUsAccounts,
    equityContribution,
    periodMovement: false,
  };
}

async function loadCompanyName(req: import("express").Request, companyId: number) {
  const fromDate = req.query.fromDate ? String(req.query.fromDate) : null;
  const toDate = req.query.toDate ? String(req.query.toDate) : null;

  const allCompanies = await storage.getAllCompanies();
  const company = allCompanies.find((c) => c.id === companyId);
  const companyName = company?.name || "Company";
  return { company, toDate, fromDate, companyName };
}

function otwLine(stockOtwValue: number) {
  return {
    name: "Stock On The Way",
    code: "STOCK_OTW",
    value: stockOtwValue,
    category: "Stock OTW",
  };
}
function missingCompanyResponse(res: Response) {
  return {
    done: true as const,
    value: { done: true as const, value: sendNoCompanySelected(res) },
  };
}
