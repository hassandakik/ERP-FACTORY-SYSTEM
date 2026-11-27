// Extracted from ./buildNetPositionExcel.ts
import {
  classifyStandardErpNetPosition,
  standardNetPositionPartyOptions,
  usesStandardErpNetPosition,
} from "../../services/accounting/standardNetPosition";
import type { Request, Response } from "express";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { sumMoney, toMoney } from "../../lib/money";
import { containers } from "@shared/schema";
import { and, eq, lte, or, sql } from "drizzle-orm";
import { classifyEquityAccounts, classifyNetPositionAccounts } from "../../netPositionHelper";
import { loadNetPositionParties } from "../../services/accounting/balances/netPositionParties";
import { ledgerCarriesStock } from "../../services/accounting/perpetualInventory/reportBasis";
import { readRetailNetPositionStock } from "../../services/retail/retailNetPositionStock";
import { companyStockValue } from "../../services/inventory/stockValuation";

export async function computeNetPositionFigures(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId)
    return {
      done: true as const,
      value: { done: true as const, value: res.status(400).json({ message: "No company selected" }) },
    };

  // Cumulative "as of" date — same approach as /api/stats/net-profit
  const fromDate = req.query.fromDate ? String(req.query.fromDate) : null;
  const toDate = req.query.toDate ? String(req.query.toDate) : null;

  const allCompanies = await storage.getAllCompanies();
  const company = allCompanies.find((c) => c.id === companyId);
  const companyName = company?.name || "Company";

  // ── 1. Accounts & voucher entries (cumulative up to toDate) ──────────
  const companyAccounts = await storage.getAllLedgerAccounts(companyId, true);

  // Ledger accounts: this company's vouchers on its own accounts (engine
  // rule 4, wave 17 A; they were read by the account's company, so another
  // company's lines on these accounts counted here). Lines of this
  // company's vouchers on another company's or a missing account are the
  // engine's missingAccount lines below. Vouchers count from
  // COALESCE(effective_date, voucher_date). COALESCE(base_debit_amount,
  // debit_amount): the historical USD base when available. Customers,
  // suppliers and employees come from the balance engine below.
  const _npExcelParams = toDate ? [companyId, toDate] : [companyId];
  const _npExcelDateClause = toDate ? "AND COALESCE(v.effective_date, v.voucher_date) <= $2" : "";

  const ledgerAccEntriesRaw = await pool.query<{
    ledger_account_id: string;
    debit_amount: string;
    credit_amount: string;
  }>(
    `SELECT ve.ledger_account_id,
                COALESCE(ve.base_debit_amount,  ve.debit_amount)  AS debit_amount,
                COALESCE(ve.base_credit_amount, ve.credit_amount) AS credit_amount
         FROM voucher_entries ve
         JOIN vouchers        v  ON ve.voucher_id        = v.id
         JOIN ledger_accounts la ON ve.ledger_account_id = la.id
         WHERE la.company_id = $1
           AND v.company_id  = $1
           AND v.optional    = false
           AND v.deleted_at IS NULL
           ${_npExcelDateClause}`,
    _npExcelParams
  );
  const ledgerAccEntries = ledgerAccEntriesRaw.rows;

  // Sum each id's debits and credits exactly, then hand numbers to the classifiers.
  const exactBalances = (rows: Array<{ id: string | null; debit_amount: string; credit_amount: string }>) => {
    const grouped = new Map<number, { debits: string[]; credits: string[] }>();
    for (const e of rows) {
      if (!e.id) continue;
      const id = parseInt(e.id);
      const cur = grouped.get(id) || { debits: [], credits: [] };
      cur.debits.push(e.debit_amount);
      cur.credits.push(e.credit_amount);
      grouped.set(id, cur);
    }
    const balances = new Map<number, { debit: number; credit: number }>();
    for (const [id, { debits, credits }] of Array.from(grouped)) {
      balances.set(id, { debit: sumMoney(debits).toNumber(), credit: sumMoney(credits).toNumber() });
    }
    return balances;
  };
  const accountBalances = exactBalances(ledgerAccEntries.map((e) => ({ ...e, id: e.ledger_account_id })));

  // ── 2. Classify accounts ──────────────────────────────────────────────
  // One supplier-inclusion rule (wave 13, owner decision 2): supplier payables
  // count in the posting company; the global parentCompanyId setting no longer gates them.
  const shouldIncludeSuppliers = true; // ERP_NET_POSITION_INCLUDES_SUPPLIERS (netPositionParties.ts)
  // SP formula: Cash + Customer A/R + Stock (inventory) → What We Have; sp_payable and Loan/Loans → What We Owe.
  const isSupplierPartner = company?.companyType === "supplier_partner";
  const useSharedNetPosition = usesStandardErpNetPosition(company?.companyType);
  // Customers, suppliers and employees from the one balance engine (as the
  // live /api/stats/net-profit); supplier-partner companies exclude
  // customers by design. Amounts not in the ledger are listed separately.
  const parties = await loadNetPositionParties(
    companyId,
    useSharedNetPosition
      ? standardNetPositionPartyOptions(toDate, "excel")
      : {
          asOf: toDate,
          customers: !isSupplierPartner,
          suppliers: shouldIncludeSuppliers,
          factorySuppliers: false,
          employees: "erp",
          codes: "erp",
          payrollCurrentBalanceMemo: true,
          banks: true,
          missingAccounts: false,
        }
  );
  const { classified, equity, ledgerStock, retailStock } = useSharedNetPosition
    ? await classifyStandardErpNetPosition({
        companyId,
        companyType: company?.companyType,
        toDate,
        companyAccounts,
        accountBalances,
        customerLedgerIds: parties.customerLedgerIds,
        report: "excel",
      })
    : await (async () => {
        const accountsForClassify = (
          isSupplierPartner
            ? companyAccounts.filter(
                (a) =>
                  a.accountType === "Cash" ||
                  a.accountType === "Loan" ||
                  a.accountType === "Loans" ||
                  a.subType === "sp_payable"
              )
            : companyAccounts.filter(
                (a) =>
                  a.subType !== "sp_stock" &&
                  a.subType !== "sp_cost_clearing" &&
                  !(a.accountType === "Liability" && (a.name as string)?.startsWith("Insurance"))
              )
        ).filter((a) => !parties.customerLedgerIds.has(a.id));
        // Perpetual inventory (wave 8.5): from the cut-over the ledger carries the stock.
        const ledgerStock = !isSupplierPartner && (await ledgerCarriesStock(companyId, toDate));
        const retailStock = await readRetailNetPositionStock(
          companyId,
          company?.companyType,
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
      })();
  let forUsTotal = classified.forUsTotal;
  let onUsTotal = classified.onUsTotal;
  const forUsAccounts = [...classified.forUsAccounts];
  const onUsAccounts = [...classified.onUsAccounts];

  // ── 3. Stock In Hand — as of toDate (live without one) ───────────────
  // Wave 11: the one stock valuation (stockValuation), SUM(total_value)
  // over the company's non-deleted locations, bale mirror left out;
  // negative stock does not subtract.
  const stockOnFloor =
    retailStock?.value ?? (ledgerStock ? 0 : Number(await companyStockValue(db, companyId, toDate)));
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
  const excelOtwQuery = toDate
    ? and(
        eq(containers.companyId, companyId),
        lte(containers.importDate, toDate),
        or(
          eq(containers.status, "OTW"),
          and(eq(containers.status, "OFFLOADED"), sql`${containers.offloadDate} > ${toDate}`)
        )
      )
    : and(eq(containers.companyId, companyId), eq(containers.status, "OTW"));
  // From the cut-over, Goods in Transit in the ledger carries the containers on the way.
  const otwContainers = ledgerStock ? [] : await db.select().from(containers).where(excelOtwQuery).execute();
  const stockOtwValue = sumMoney(
    otwContainers.map((container) => {
      const gTotal = toMoney(container.grandTotal);
      return gTotal.isZero() ? container.itemsTotal : gTotal;
    })
  ).toNumber();
  if (stockOtwValue > 0) {
    forUsTotal += stockOtwValue;
    forUsAccounts.push({
      name: "Stock On The Way",
      code: "STOCK_OTW",
      value: stockOtwValue,
      category: "Stock OTW",
    });
  }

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
  };
}
