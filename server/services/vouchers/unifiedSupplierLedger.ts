/**
 * The unified ERP supplier ledger (GET /api/suppliers/:id/unified-ledger) on
 * the one supplier rule (accounting audit wave 14; wave 13 owner decision 2).
 *
 *   - Lines: per company read (the companyId filter, else every company the
 *     caller may see), the lines the balance engine attributes to the
 *     supplier (partyLineRules.higherPriorityTargetsAbsent: a supplier-tagged
 *     line on a ledger account, bank or fixed asset belongs to that account),
 *     dated COALESCE(effective_date, voucher_date).
 *   - Opening: the supplier's opening with its side, counted only in the
 *     supplier's own company (the posting company), plus, with a startDate,
 *     the lines before it — the engine's period opening. It used to be the
 *     unsided master opening, shown only when the viewing company was the
 *     parent by the global parentCompanyId setting.
 *   - So for an ordinary company the closing balance equals the engine's
 *     (getSupplierBalanceForContext), whatever the global setting says.
 *   - Supplier-partner companies (documented design): their supplier credits
 *     are posted on the SP payable ledger with the supplier tagged, and this
 *     page is their supplier-tagged payable evidence (the SP reconciliation
 *     reads the same lines). In those companies every supplier-tagged line is
 *     listed and counted; a line the engine gives to the account carries
 *     `spPayableEvidence: true`.
 */
import { pool } from "../../db";
import { storage } from "../../storage";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { higherPriorityTargetsAbsent } from "../accounting/balances/partyLineRules";
import { getSupplierBalanceForContext } from "../helpers/supplierBalanceContext";

/**
 * One line of the supplier statement.
 *
 * The synthetic "opening" row carries no voucher, so the voucher-derived fields
 * are nullable on this shape even though the underlying columns are NOT NULL.
 */
export interface SupplierStatementTransaction {
  type: "voucher" | "opening";
  date: string | null;
  companyId: number | null;
  companyName: string;
  docNumber: string;
  voucherId: number | null;
  description: string;
  voucherType: string;
  paymentJournal?: boolean;
  debit: number;
  credit: number;
  /** Supplier-partner companies only: a supplier-tagged line the engine gives to its account. */
  spPayableEvidence?: true;
}

/**
 * A statement line with its running balance. Container fields are filled in
 * afterwards for rows whose narration mentions an ISO 6346 container number.
 */
export interface SupplierStatementRow extends SupplierStatementTransaction {
  balance: number;
  containerNumber?: string;
  containerId?: number | null;
  destinationCompanyId?: number | null;
  destinationCompanyName?: string | null;
}

const SUPPLIER_OWNED_LINE = higherPriorityTargetsAbsent("ve", "supplier_id");

/** Cr-positive net of supplier-tagged lines the engine gives to another target, before `startDate`. */
async function evidenceBroughtForward(supplierId: number, companyId: number, startDate: string) {
  const result = await pool.query<{ net: string }>(
    `SELECT COALESCE(SUM(ve.credit_amount::numeric - ve.debit_amount::numeric), 0)::text AS net
       FROM voucher_entries ve
       JOIN vouchers v ON v.id = ve.voucher_id
      WHERE ve.supplier_id = $1 AND v.company_id = $2
        AND v.optional = false AND v.deleted_at IS NULL
        AND NOT (${SUPPLIER_OWNED_LINE})
        AND COALESCE(v.effective_date::date, v.voucher_date::date) < $3::date`,
    [supplierId, companyId, startDate]
  );
  return toMoney(result.rows[0]?.net ?? 0);
}

function companiesById<T extends { id: number }>(rows: ReadonlyArray<T | null | undefined>): Map<number, T> {
  const companyMap = new Map<number, T>();
  for (const company of rows) if (company) companyMap.set(company.id, company);
  return companyMap;
}

function byTransactionDate(a: SupplierStatementTransaction, b: SupplierStatementTransaction): number {
  const dateA = a.date ? new Date(a.date).getTime() : 0;
  const dateB = b.date ? new Date(b.date).getTime() : 0;
  return dateA - dateB;
}

export async function buildUnifiedSupplierLedger(input: {
  supplierId: number;
  companyIds: readonly number[];
  startDate?: string;
  endDate?: string;
}): Promise<SupplierStatementRow[]> {
  const { supplierId, companyIds, startDate, endDate } = input;
  if (startDate && endDate && startDate > endDate) return [];
  const [supplier, companyRows] = await Promise.all([
    storage.getSupplierById(supplierId),
    Promise.all(companyIds.map((companyId) => storage.getCompanyById(companyId))),
  ]);
  const companyMap = companiesById(companyRows);

  const transactions: SupplierStatementTransaction[] = [];
  let opening = new MoneyDecimal(0);
  const perCompany = await Promise.all(
    companyIds.map(async (companyId) => {
      const supplierPartner = companyMap.get(companyId)?.companyType === "supplier_partner";
      const [owned, all, engine, carried] = await Promise.all([
        storage.getVoucherEntriesBySupplier(supplierId, companyId, startDate, endDate, { ownedOnly: true }),
        supplierPartner
          ? storage.getVoucherEntriesBySupplier(supplierId, companyId, startDate, endDate)
          : Promise.resolve(null),
        supplier ? getSupplierBalanceForContext(supplier, companyId, { startDate, endDate }) : Promise.resolve(null),
        supplierPartner && startDate
          ? evidenceBroughtForward(supplierId, companyId, startDate)
          : Promise.resolve(new MoneyDecimal(0)),
      ]);
      return { companyId, owned, all, engine, carried };
    })
  );
  for (const { companyId, owned, all, engine, carried } of perCompany) {
    // The engine's period opening (Cr positive): the opening with its side in
    // the supplier's own company only, plus owned lines before startDate.
    opening = opening.plus(engine?.periodOpeningBalance ?? 0).plus(carried);
    const ownedIds = new Set(owned.map((entry) => entry.entryId));
    const company = companyMap.get(companyId);
    for (const entry of all ?? owned) {
      const buildVoucherTransaction = (): (typeof transactions)[number] => ({
        type: "voucher",
        date: entry.voucherDate,
        companyId: entry.companyId,
        companyName: company?.name || "Unknown",
        docNumber: entry.voucherNumber,
        voucherId: entry.voucherId,
        description: entry.narration || entry.voucherDescription || "",
        voucherType: entry.voucherType,
        debit: toMoney(entry.debitAmount || 0).toNumber(),
        credit: toMoney(entry.creditAmount || 0).toNumber(),
        ...(ownedIds.has(entry.entryId) ? {} : { spPayableEvidence: true as const }),
      });
      transactions.push(buildVoucherTransaction());
    }
  }

  // A supplier debit can also be a return. Only mark journals with a
  // corresponding funds movement or explicit payment evidence.
  const journals = transactions.filter(t => t.voucherType === "Journal" && t.voucherId);
  if (journals.length) {
    const payments = await pool.query<{id:number}>(`
      SELECT v.id FROM vouchers v
      WHERE v.id = ANY($1::int[]) AND v.company_id = ANY($2::int[])
        AND v.voucher_type='Journal' AND NOT v.optional AND v.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM purchase_orders p WHERE p.voucher_id=v.id)
        AND coalesce(v.description,'') !~* '(original po|po adjustment|purchase order|extra charge|freight|surcharge|fumigation|documentation|clearance|po charge|container cost|container adjustment|linked partial return|supplier balance centralization|container charge|offload charge|freight adjustment|reconciliation|supplier return)'
        AND (EXISTS (
          SELECT 1 FROM voucher_entries x
          LEFT JOIN ledger_accounts l ON l.id=x.ledger_account_id AND l.company_id=v.company_id
          WHERE x.voucher_id=v.id AND x.company_id=v.company_id
          AND (x.bank_account_id IS NOT NULL OR lower(l.account_type) IN ('cash','bank','cash in hand','bank account')
            OR lower(l.sub_type) IN ('cash','bank','cash in hand','bank account'))
          AND EXISTS (SELECT 1 FROM voucher_entries s WHERE s.voucher_id=v.id AND s.supplier_id=$3
            AND ((s.debit_amount>0 AND x.credit_amount>0) OR (s.credit_amount>0 AND x.debit_amount>0))))
          OR coalesce(v.description,'') ~* '(^|[^a-z])(payment|receipt|paid to|received from|cash paid|cash received)([^a-z]|$)')
    `, [journals.map(t=>t.voucherId), companyIds, supplierId]);
    const ids = new Set(payments.rows.map(r=>Number(r.id)));
    for (const row of journals) row.paymentJournal = ids.has(Number(row.voucherId));
  }
  // Oldest first for the running balance.
  transactions.sort(byTransactionDate);

  const result: SupplierStatementRow[] = [];
  if (!opening.isZero()) {
    result.push({
      type: "opening",
      date: null,
      companyId: null,
      companyName: "Opening Balance",
      docNumber: "-",
      voucherId: null,
      description: "Opening Balance",
      voucherType: "Opening",
      debit: 0,
      credit: 0,
      balance: opening.toNumber(),
    });
  }
  let balance = opening;
  for (const t of transactions) {
    balance = balance.plus(t.credit).minus(t.debit);
    result.push({ ...t, balance: balance.toNumber() });
  }
  return result;
}
