import { isRentalWorkflowVoucher, voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { propertyPayments } from "@shared/schema";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThrough } from "../accounting/scheduledPostingScope";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { writeAuditEvent } from "../audit";
import { verifyAndReconcileZakariaRent } from "./reconcileZakariaRent";
import { RENT_RECOGNITION_HOLD_PREFIX } from "./rentRecognitionHold";
import {
  calendarShares,
  bookedRentVoucherNumber,
  type RentSource,
  maliBookedSchedule,
  type BookedSource,
  type BookedMonth,
} from "./maliBookedSchedule";

const prefix = "MALI-USD-2026-";
const actor = { userId: "system", username: "mali-original-rent" };
const dollars = (n: number) => (n / 100).toFixed(2);
const group = (s: BookedSource) => prefix + s.entry;
const marker = (s: BookedSource) => RENT_RECOGNITION_HOLD_PREFIX + " " + group(s);
const description = (s: BookedSource, m: BookedMonth) => group(s) + "/" + m.end;

function requireMatch(ok: unknown, context: string): asserts ok {
  if (!ok) throw new Error("Mali booked rent mismatch: " + context);
}

async function checkSource(tx: DbTransaction, s: BookedSource) {
  const result = await tx.execute(sql`
    SELECT v.id FROM vouchers v
    JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=9 AND e.id=${s.entry}
    JOIN voucher_entries k ON k.voucher_id=v.id AND k.company_id=9 AND k.id=${s.cash}
    JOIN property_contracts c ON c.company_id=9 AND c.id=${s.contract}
    JOIN property_units u ON u.id=c.unit_id AND u.company_id=9
    WHERE v.id=${s.voucher} AND v.company_id=9 AND v.voucher_type='Payment'
      AND v.voucher_date=${s.paid} AND v.currency='USD' AND v.deleted_at IS NULL AND NOT v.optional
      AND v.reversal_of_voucher_id IS NULL AND NOT EXISTS
        (SELECT 1 FROM vouchers r WHERE r.company_id=9 AND r.reversal_of_voucher_id=v.id AND r.deleted_at IS NULL)
      AND e.ledger_account_id=${s.account} AND e.debit_amount=${dollars(s.cents)} AND e.credit_amount=0
      AND k.ledger_account_id=380 AND k.credit_amount=e.debit_amount AND k.debit_amount=0
      AND COALESCE(e.base_debit_amount,e.debit_amount)=e.debit_amount
      AND COALESCE(k.base_credit_amount,k.credit_amount)=k.credit_amount
      AND c.module='ERP' AND c.currency='CFA' AND c.start_date=${s.start} AND c.rental_amount=${s.cfa}
      AND c.linked_company_id IS NULL AND NOT c.is_internal AND c.billing_policy='ANNIVERSARY'
      AND u.unit_type='SHOP' AND u.module='ERP' AND u.id=${s.unit}
    FOR SHARE OF v,e,k,c,u`);
  requireMatch(result.rows.length === 1, group(s));
}

async function journal(tx: DbTransaction, date: string, id: string, debit: number, credit: number, cents: number) {
  requireMatch([4920, 4921, 4931].includes(debit) && credit !== 380 && credit !== debit, id);
  const result = await postErpVoucherTx(tx, {
    companyId: 9,
    sourceModule: "ERP",
    currency: "USD",
    voucherType: "Journal",
    voucherNumber: bookedRentVoucherNumber(date, id),
    voucherDate: date,
    description: id,
    actor: { ...actor, reason: "Original USD rent allocation" },
    source: { type: "mali-booked-rent", id },
    lines: [
      { ledgerAccountId: debit, debit: dollars(cents), narration: id },
      { ledgerAccountId: credit, credit: dollars(cents), narration: id },
    ],
  });
  requireMatch(
    isRentalWorkflowVoucher(result.voucher) && voucherMutationBlockReason(result.voucher),
    "rental journal protection"
  );
  const voucherId = result.voucher.id;
  const proof = await tx.execute(sql`
    SELECT v.id FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=9
    WHERE v.id=${voucherId} AND v.company_id=9 AND v.voucher_date=${date} AND v.currency='USD'
      AND NOT v.optional AND v.deleted_at IS NULL AND v.voucher_type='Journal'
    GROUP BY v.id HAVING count(*)=2 AND
      count(*) FILTER (WHERE e.ledger_account_id=${debit} AND e.debit_amount=${dollars(cents)})=1 AND
      count(*) FILTER (WHERE e.ledger_account_id=${credit} AND e.credit_amount=${dollars(cents)})=1`);
  requireMatch(proof.rows.length === 1, id);
  await writeAuditEvent(
    {
      ...actor,
      companyId: 9,
      action: "create",
      tableName: "vouchers",
      recordId: voucherId,
      recordIdentifier: result.voucher.voucherNumber,
      changes: { allocation: { new: { id, date, debit, credit, cents } } },
    },
    tx
  );
  return voucherId;
}

async function linkMonth(tx: DbTransaction, s: BookedSource, m: BookedMonth) {
  const linked = await tx.execute(sql`
    INSERT INTO property_monthly_ledger AS l
      (company_id,module,contract_id,unit_id,year,month,expected_amount,paid_amount,used_prepaid_account,notes)
    VALUES (9,'ERP',${s.contract},${s.unit},${m.year},${m.month},${s.cfa},${s.cfa},true,${marker(s)})
    ON CONFLICT (contract_id,year,month) DO UPDATE SET expected_amount=excluded.expected_amount,
      paid_amount=excluded.paid_amount,used_prepaid_account=true,notes=excluded.notes
    WHERE l.company_id=9 AND l.module='ERP' AND l.unit_id=excluded.unit_id AND l.paid_amount=0
      AND l.expected_amount IN (0,excluded.expected_amount) AND l.accrual_voucher_id IS NULL
      AND NOT l.used_advance_account AND NOT l.used_prepaid_account AND l.notes IS NULL
    RETURNING id`);
  requireMatch(linked.rows.length === 1, description(s, m));
  await tx.insert(propertyPayments).values({
    companyId: 9,
    module: "ERP",
    contractId: s.contract,
    unitId: s.unit,
    ledgerRowId: Number(linked.rows[0].id),
    cashAccountId: 380,
    voucherId: s.voucher,
    amount: String(s.cfa),
    paymentDate: s.paid,
    forYear: m.year,
    forMonth: m.month,
    currency: "CFA",
    exchangeRate: ((s.cfa * 100) / m.usd).toFixed(6),
    notes: description(s, m) + " USD " + dollars(m.usd),
    postingStatus: "POSTED",
    postedAt: new Date(),
    paymentGroupId: group(s),
  });
}

async function recognize(tx: DbTransaction, s: BookedSource, m: BookedMonth, today: string, closed: string | null) {
  const rows = await tx.execute(sql`
    SELECT l.id,l.accrual_voucher_id,l.notes FROM property_monthly_ledger l
    JOIN property_payments p ON p.ledger_row_id=l.id AND p.company_id=9 AND p.module='ERP'
    WHERE l.company_id=9 AND l.module='ERP' AND l.contract_id=${s.contract} AND l.unit_id=${s.unit}
      AND l.year=${m.year} AND l.month=${m.month} AND (l.notes=${marker(s)} OR starts_with(l.notes,${marker(s) + "/partial/"}))
      AND l.used_prepaid_account AND NOT l.used_advance_account AND l.paid_amount=${s.cfa}
      AND l.expected_amount=${s.cfa} AND p.contract_id=l.contract_id AND p.unit_id=l.unit_id
      AND p.payment_group_id=${group(s)} AND p.voucher_id=${s.voucher} AND p.posting_status='POSTED'
      AND p.amount=l.paid_amount AND p.currency='CFA' AND p.payment_date=${s.paid}
      AND p.for_year=l.year AND p.for_month=l.month AND p.cash_account_id=380
    FOR UPDATE OF l,p`);
  requireMatch(rows.rows.length === 1, description(s, m));
  const row = rows.rows[0];
  if (row.accrual_voucher_id !== null) return 0;
  const shares = calendarShares(m);
  const first = shares[0];
  const partial = row.notes !== marker(s);
  if (partial) {
    const previous = Number(String(row.notes).slice((marker(s) + "/partial/").length));
    requireMatch(shares.length === 2 && Number.isSafeInteger(previous) && previous > 0, "invalid partial link");
    const proof = await tx.execute(sql`
      SELECT v.id FROM vouchers v JOIN voucher_entries e ON e.company_id=9 AND e.voucher_id=v.id
      WHERE v.id=${previous} AND v.company_id=9 AND v.voucher_date=${first.date}
        AND v.description=${description(s, m) + "/" + first.date} AND v.currency='USD'
        AND v.voucher_type='Journal' AND v.deleted_at IS NULL AND NOT v.optional
        AND NOT EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id=9 AND r.reversal_of_voucher_id=v.id AND r.deleted_at IS NULL)
      GROUP BY v.id HAVING count(*)=2 AND
        count(*) FILTER (WHERE e.ledger_account_id=4921 AND e.debit_amount=${dollars(first.cents)})=1 AND
        count(*) FILTER (WHERE e.ledger_account_id=4920 AND e.credit_amount=${dollars(first.cents)})=1`);
    requireMatch(proof.rows.length === 1, "prior recognition changed");
  }
  let posted = 0;
  for (let i = partial ? 1 : 0; i < shares.length; i++) {
    const { date, cents } = shares[i];
    if (date > today) break;
    requireMatch(!closed || date > closed, "closed period " + date);
    const late = date < s.paid;
    const key = description(s, m) + "/" + date;
    const id = await journal(tx, date, key, 4921, late ? 4931 : 4920, cents);
    if (late) await journal(tx, s.paid, key + "/settle", 4931, 4920, cents);
    const complete = i === shares.length - 1;
    const stamp = await tx.execute(sql`UPDATE property_monthly_ledger
      SET accrual_voucher_id=${complete ? id : null},
          notes=CASE WHEN ${complete} THEN notes ELSE ${marker(s) + "/partial/" + id} END
      WHERE company_id=9 AND id=${Number(row.id)} AND accrual_voucher_id IS NULL RETURNING id`);
    requireMatch(stamp.rows.length === 1, key);
    posted++;
  }
  return posted;
}

// Only the explicit maintenance command can install the reviewed schedule.
// A recurring tick with no linked rows is always a no-op.
export async function runMaliBookedRent(mode: "preview" | "install" | "due") {
  requireMatch(mode === "due" || mode === "preview" || mode === "install", "mode");
  return db.transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, 9);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(9, 20261218)`);
      const existing = await tx.execute(sql`SELECT id FROM property_payments
      WHERE company_id=9 AND module='ERP' AND payment_group_id LIKE 'MALI-USD-2026-%' FOR UPDATE`);
      if (mode === "due" && !existing.rows.length) return 0;
      requireMatch(existing.rows.length === (mode === "due" ? 31 : 0), "partial or prior installation");
      const today = await companyBusinessDate(9, tx);
      const closed = await companyClosedThrough(9, tx);
      if (mode === "due") {
        const pending = await tx.execute(sql`SELECT id FROM property_monthly_ledger WHERE company_id=9
        AND module='ERP' AND accrual_voucher_id IS NULL AND notes LIKE '[RENT_RECOGNITION_HOLD] MALI-USD-2026-%' LIMIT 1`);
        if (!pending.rows.length) return 0;
      }
      const raw = await tx.execute<RentSource>(sql`
SELECT c.id AS contract,v.id AS voucher,e.id AS entry,k.id AS cash,v.voucher_date::text AS paid,
 (e.debit_amount*100)::int AS cents,c.unit_id AS unit,b.reviewed_name AS name,c.start_date::text AS start,
 c.rental_amount::int AS cfa,e.ledger_account_id AS account,
 case when v.voucher_date='2026-01-28' and b.account_id=466 then 6 when b.account_id=4907 then 1 else 3 end AS count
 FROM property_contracts c JOIN property_units u ON u.id=c.unit_id AND u.company_id=c.company_id
 -- Exact original source mappings independently verified against the existing SHA256 guard.
 -- Reviewed names are snapshot labels only; display names remain editable.
 JOIN (VALUES (57,45,466,'MALI SHOP'), (59,46,473,'MALI DEPOT'),
              (58,84,4814,'MALI DEPOT 2'), (56,85,4907,'ZAKARIA''S HOUSE'))
   AS b(contract_id,unit_id,account_id,reviewed_name) ON b.contract_id=c.id AND b.unit_id=u.id
 JOIN ledger_accounts a ON a.company_id=c.company_id AND a.id=b.account_id
 JOIN voucher_entries e ON e.company_id=c.company_id AND e.ledger_account_id=a.id AND e.debit_amount>0
 JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=c.company_id
 JOIN voucher_entries k ON k.company_id=c.company_id AND k.voucher_id=v.id AND k.ledger_account_id=380 AND k.credit_amount=e.debit_amount
 WHERE c.company_id=9 AND c.module='ERP' AND v.voucher_type='Payment' AND v.deleted_at IS NULL AND NOT v.optional
 AND v.voucher_date BETWEEN '2026-01-01' AND '2026-12-16' ORDER BY v.voucher_date,e.id
    `);
      const sources = raw.rows;
      await verifyAndReconcileZakariaRent(tx, sources, closed, mode);
      const ids = (values: number[]) =>
        sql.join(
          values.map((id) => sql`${id}`),
          sql`, `
        );
      const contractIds = ids(sources.map((s) => s.contract));
      const voucherIds = ids(sources.map((s) => s.voucher));
      const accountIds = ids(sources.map((s) => s.account));
      const accounts = await tx.execute(sql`SELECT id FROM ledger_accounts WHERE company_id=9
      AND active AND deleted_at IS NULL AND ((id=4920 AND account_type='Asset')
      OR (id=4921 AND account_type='Indirect Expense')
      OR (id=4931 AND account_type='Liability')
      OR (id IN (${accountIds}) AND account_type IN ('Expense','Indirect Expense'))
      OR (id=380 AND account_type='Cash')) FOR SHARE`);
      requireMatch(accounts.rows.length === 8, "accounts");
      if (mode !== "due") {
        const conflict = await tx.execute(sql`SELECT id FROM property_payments WHERE company_id=9
        AND (contract_id IN (${contractIds}) OR voucher_id IN (${voucherIds}))
        UNION ALL SELECT id FROM vouchers WHERE company_id=9 AND description LIKE 'MALI-USD-2026-%'`);
        requireMatch(!conflict.rows.length, "prior activity");
        const contracts = await tx.execute(sql`SELECT id FROM property_contracts WHERE company_id=9
        AND id IN (${contractIds}) AND status='ACTIVE' AND end_date IS NULL FOR UPDATE`);
        requireMatch(contracts.rows.length === 4, "inactive contract");
      }
      let count = 0;
      for (const s of maliBookedSchedule(sources)) {
        await checkSource(tx, s);
        if (mode !== "due") {
          requireMatch(today >= s.paid && (!closed || s.paid > closed), "payment period");
          await journal(tx, s.paid, group(s), 4920, s.account, s.cents);
          for (const month of s.months) await linkMonth(tx, s, month);
        }
        for (const month of s.months) count += await recognize(tx, s, month, today, closed);
      }
      if (mode === "preview") throw new PreviewRollback(count);
      return count;
    },
    { isolationLevel: "serializable" }
  );
}

export class PreviewRollback extends Error {
  constructor(readonly recognized: number) {
    super("Mali rent preview rolled back");
  }
}
