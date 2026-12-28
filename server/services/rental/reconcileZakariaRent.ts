import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { writeAuditEvent } from "../audit";
import { verifyRentSources, type RentSource } from "./maliBookedSchedule";

import { ZAKARIA_ORIGINAL_START, ZAKARIA_CORRECTED_START } from "./zakariaRentPeriod";

const group = "MALI-USD-2026-76779";
const marker = "[RENT_RECOGNITION_HOLD] " + group;

function requireRow(rows: unknown[], description: string) {
  if (rows.length !== 1) throw new Error("Zakaria rent reconciliation: " + description);
}

async function proveUnrecognizedPrepaid(tx: DbTransaction) {
  const vouchers = await tx.execute(sql`
    SELECT v.id FROM vouchers v
    JOIN voucher_entries e ON e.company_id=9 AND e.voucher_id=v.id
    WHERE v.company_id=9 AND v.id=23773 AND v.description=${group}
      AND v.voucher_date='2026-12-16' AND v.currency='USD'
      AND v.voucher_type='Journal' AND v.deleted_at IS NULL AND NOT v.optional
      AND NOT EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id=9
        AND r.deleted_at IS NULL AND (r.reversal_of_voucher_id=v.id OR
          starts_with(r.description,${group + "/"})))
    GROUP BY v.id HAVING count(*)=2 AND
      count(*) FILTER (WHERE e.ledger_account_id=4920 AND e.debit_amount=505.71
        AND e.credit_amount=0 AND COALESCE(e.base_debit_amount,e.debit_amount)=505.71)=1 AND
      count(*) FILTER (WHERE e.ledger_account_id=4907 AND e.credit_amount=505.71
        AND e.debit_amount=0 AND COALESCE(e.base_credit_amount,e.credit_amount)=505.71)=1
  `);
  requireRow(vouchers.rows, "original prepaid journal changed or rent already recognized");
}

async function moveAllocation(tx: DbTransaction) {
  const payment = await tx.execute(sql`
    UPDATE property_payments SET for_year=2027,for_month=1,
      notes=${group + "/2027-01-31 USD 505.71"}
    WHERE company_id=9 AND module='ERP' AND id=649 AND contract_id=56 AND unit_id=85
      AND ledger_row_id=1061554 AND cash_account_id=380 AND voucher_id=23606
      AND amount=310000 AND payment_date='2026-12-16' AND for_year=2026 AND for_month=12
      AND currency='CFA' AND exchange_rate=612.999545 AND posting_status='POSTED'
      AND payment_group_id=${group} AND notes=${group + "/2027-01-15 USD 505.71"}
    RETURNING id
  `);
  requireRow(payment.rows, "original payment changed");
  const ledger = await tx.execute(sql`
    UPDATE property_monthly_ledger SET year=2027,month=1
    WHERE company_id=9 AND module='ERP' AND id=1061554 AND contract_id=56 AND unit_id=85
      AND year=2026 AND month=12 AND expected_amount=310000 AND paid_amount=310000
      AND used_prepaid_account AND NOT used_advance_account AND notes=${marker}
      AND accrual_voucher_id IS NULL AND voucher_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM property_monthly_ledger m
        WHERE m.company_id=9 AND m.contract_id=56 AND m.year=2027 AND m.month=1)
    RETURNING id
  `);
  requireRow(ledger.rows, "original month changed or January already exists");
}

async function auditCorrection(tx: DbTransaction) {
  const actor = { userId: "system", username: "mali-zakaria-rent-period", companyId: 9, action: "update" } as const;
  await writeAuditEvent(
    {
      ...actor,
      tableName: "property_contracts",
      recordId: 56,
      recordIdentifier: "Contract#56",
      changes: { startDate: { old: ZAKARIA_ORIGINAL_START, new: ZAKARIA_CORRECTED_START } },
    },
    tx
  );
  await writeAuditEvent(
    {
      ...actor,
      tableName: "property_monthly_ledger",
      recordId: 1061554,
      recordIdentifier: group,
      changes: { period: { old: "2026-12", new: "2027-01" } },
    },
    tx
  );
  await writeAuditEvent(
    {
      ...actor,
      tableName: "property_payments",
      recordId: 649,
      recordIdentifier: group,
      changes: {
        allocation: { old: "2026-12", new: "2027-01" },
        notes: { old: group + "/2027-01-15 USD 505.71", new: group + "/2027-01-31 USD 505.71" },
      },
    },
    tx
  );
}

// Runs only inside the existing Mali booked rent transaction AFTER its exact
// source snapshot has been verified. Never re-post the original cash or deposit.
async function reconcileZakariaRent(tx: DbTransaction, sources: RentSource[], closed: string | null) {
  const source = sources.find((row) => row.contract === 56);
  if (!source || source.start !== ZAKARIA_ORIGINAL_START) return;
  if (closed && closed >= ZAKARIA_ORIGINAL_START) throw new Error("Zakaria rent period is closed");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('rental-contract:9:56'))`);
  await proveUnrecognizedPrepaid(tx);
  const contract = await tx.execute(sql`
    UPDATE property_contracts SET start_date=${ZAKARIA_CORRECTED_START}
    WHERE company_id=9 AND module='ERP' AND id=56 AND unit_id=85
      AND start_date=${ZAKARIA_ORIGINAL_START} AND billing_policy='ANNIVERSARY'
      AND status='ACTIVE' AND end_date IS NULL AND rental_amount=310000
      AND guarantee_amount=620000 AND currency='CFA' AND NOT is_internal AND linked_company_id IS NULL
      AND (SELECT count(*) FROM property_payments WHERE company_id=9 AND contract_id=56)=1
    RETURNING id
  `);
  requireRow(contract.rows, "contract changed");
  await moveAllocation(tx);
  await auditCorrection(tx);
  source.start = ZAKARIA_CORRECTED_START;
}

export async function verifyAndReconcileZakariaRent(
  tx: DbTransaction,
  sources: RentSource[],
  closed: string | null,
  mode: "preview" | "install" | "due"
) {
  verifyRentSources(sources);
  if (mode === "due") await reconcileZakariaRent(tx, sources, closed);
}
