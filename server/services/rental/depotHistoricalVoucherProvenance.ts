import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type { DbTransaction } from "../../db";
import { assertStandalone, assertNoLinkedManualVoucherSources } from "../accounting/manualVoucherValidation";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

const reviewedSources = new Map([
  ["PAYMENT-1769767729303", { date: "2026-01-28", rent: 3947, module: "ERP", engine: false }],
  ["PAYMENT-1777394181466", { date: "2026-04-28", rent: 4018, module: "ERP", engine: false }],
  ["PAYMENT-1785254609035", { date: "2026-07-28", rent: 3763, module: null, engine: false }],
  ["PV-9-2026-000013", { date: "2026-10-31", rent: 3676, module: null, engine: true }],
]);

type ProvenanceInput = {
  companyId: number;
  voucher: {
    id: number;
    voucherNumber: string;
    voucherDate: string;
    totalAmount: string;
    sourceModule: string | null;
    postedByEngine: boolean;
  };
  entryId: number;
  rentUsd: string;
  ownerId: string;
  reason: string;
  adoptLegacy: boolean;
};

async function verifyLegacyEvidence(tx: DbTransaction, input: ProvenanceInput) {
  const { companyId, voucher } = input;
  const legacy = await tx.execute<{ history: boolean }>(sql`
    SELECT balance_guard_exempt_history AS history FROM vouchers
    WHERE company_id=${companyId} AND id=${voucher.id}
    FOR SHARE
  `);
  const history = legacy.rows[0]?.history;
  if (history === undefined || history !== !voucher.postedByEngine) {
    return refuse("LEGACY_VOUCHER_ADOPTION_HISTORY_MARKER_UNVERIFIED");
  }
  const audit = await tx.execute<{ id: number }>(sql`
    SELECT id FROM audit_log
    WHERE company_id=${companyId} AND record_id=${voucher.id} AND table_name='vouchers' AND action='create'
      AND record_identifier=${voucher.voucherNumber}
      AND changes #>> '{voucherType,new}' = 'Payment'
      AND changes #>> '{date,new}' = ${voucher.voucherDate}
      AND changes #>> '{amount,new}' = ${new Decimal(voucher.totalAmount).toFixed(2)}
    ORDER BY id FOR SHARE
  `);
  if (voucher.sourceModule === null && audit.rows.length !== 1) {
    return refuse("LEGACY_VOUCHER_ADOPTION_CREATE_AUDIT_UNVERIFIED");
  }
  return { history, matchedCreateAuditIds: audit.rows.map(({ id }) => id) };
}

export async function reviewDepotVoucherProvenance(tx: DbTransaction, input: ProvenanceInput) {
  const { companyId, voucher } = input;
  if (!input.adoptLegacy) {
    if (voucher.sourceModule !== "ERP") return refuse("LEGACY_VOUCHER_ADOPTION_REQUIRED");
    await assertStandalone(tx, companyId, voucher.id);
    return { type: "CANONICAL_MANUAL_POSTING" as const, originalSourceModule: voucher.sourceModule };
  }
  const expected = reviewedSources.get(voucher.voucherNumber);
  if (
    companyId !== 9 ||
    !expected ||
    voucher.voucherDate !== expected.date ||
    voucher.sourceModule !== expected.module ||
    voucher.postedByEngine !== expected.engine ||
    !new Decimal(input.rentUsd).eq(expected.rent)
  ) {
    return refuse("LEGACY_VOUCHER_ADOPTION_OUT_OF_SCOPE");
  }
  const originals = await tx.execute(sql`
    SELECT id FROM accounting_posting_requests WHERE company_id=${companyId} AND voucher_id=${voucher.id}
    FOR SHARE
  `);
  if (originals.rows.length) return refuse("LEGACY_VOUCHER_ADOPTION_CANONICAL_SOURCE_EXISTS");
  const evidence = await verifyLegacyEvidence(tx, input);
  await assertNoLinkedManualVoucherSources(tx, companyId, voucher.id);
  return {
    type: "LEGACY_VOUCHER_ADOPTION" as const,
    originalSourceModule: voucher.sourceModule,
    postedByEngine: voucher.postedByEngine,
    sourceVoucherId: voucher.id,
    sourceEntryId: input.entryId,
    ownerId: input.ownerId,
    reason: input.reason,
    ...evidence,
  };
}
