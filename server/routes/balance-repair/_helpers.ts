/**
 * Shared state and helpers for the balanceRepairRoutes routes.
 *
 * Extracted verbatim from the former single-file balanceRepairRoutes.ts.
 */
import { sql } from "drizzle-orm";
import { findLedgerAccountByRoleName } from "../../services/accounting/ledgerRoleIdentity";
import type { DatabaseOrTransaction } from "../../db";
import { ledgerAccounts } from "../../../shared/schema";
import { toMoney } from "../../lib/money";

// ── Helpers ──────────────────────────────────────────────────────────────────

export function parseNum(v: unknown): number {
  return toMoney(String(v ?? "")).toNumber();
}

export async function findOrCreateLedgerAccount(
  exec: DatabaseOrTransaction,
  companyId: number,
  name: string,
  accountType: string,
  code: string,
  subType?: string
): Promise<number> {
  const existing = await findLedgerAccountByRoleName(exec, companyId, name);
  if (existing) return existing.id;
  const [created] = await exec
    .insert(ledgerAccounts)
    .values({
      companyId,
      code: `${code}-${Date.now()}`,
      name,
      accountType: accountType,
      subType: subType ?? null,
      active: true,
    })
    .returning();
  return created.id;
}

// ── Types shared between scan & apply ────────────────────────────────────────

export interface LedgerDrift {
  id: number;
  contractId: number;
  year: number;
  month: number;
  module: string;
  tenantName: string;
  unitLabel: string;
  storedPaid: number;
  computedPaid: number;
  diff: number;
}

export interface VoucherEntryMissing {
  paymentId: number;
  voucherId: number;
  contractId: number;
  module: string;
  tenantName: string;
  unitLabel: string;
  amount: number;
  paymentDate: string;
  cashAccountId: number | null;
  cashAccountName: string;
  unitType: string; // SHOP or WAREHOUSE
  issue: "EMPTY_VOUCHER" | "SOFT_DELETED_VOUCHER";
}

export interface OrphanedTransfer {
  transferId: number;
  description: string;
  amount: number;
  transferDate: string;
  fromCompanyName: string;
  toCompanyName: string;
  orphanedSide: "FROM" | "TO";
  orphanedVoucherId: number;
  issue: "SOFT_DELETED" | "EMPTY_ENTRIES";
}

export interface DepositFlagMismatch {
  contractId: number;
  tenantName: string;
  unitLabel: string;
  module: string;
  guaranteeAmount: number;
  voucherAmount?: number;
  flagValue: boolean;
  voucherExists: boolean;
  issue: "STALE_FLAG" | "MISSING_FLAG" | "AMOUNT_MISMATCH";
}

export interface ScanResult {
  ledgerDrifts: LedgerDrift[];
  voucherEntryMissing: VoucherEntryMissing[];
  orphanedTransfers: OrphanedTransfer[];
  depositFlagMismatches: DepositFlagMismatch[];
  totalDiscrepancies: number;
}

// Snapshot for undo
export interface ApplySnapshot {
  ledgerSnapshots: { id: number; oldPaid: number; newPaid: number }[];
  voucherEntriesAdded: number[]; // voucherEntry ids that were inserted (we delete them on undo)
  vouchersUndeleted: { id: number }[]; // vouchers that had deletedAt cleared
  orphanedVouchersDeleted: {
    id: number;
    voucherNumber: string;
    companyId: number;
    totalAmount: string;
    voucherType: string;
    voucherDate: string;
    description: string | null;
    entries: { ledgerAccountId: number | null; debitAmount: string; creditAmount: string; narration: string | null }[];
  }[];
  transfersDeleted: {
    id: number;
    transferType: string;
    fromCompanyId: number;
    toCompanyId: number;
    transferDate: string;
    amount: string;
    fromLedgerAccountId: number;
    toLedgerAccountId: number;
    fromVoucherId: number | null;
    toVoucherId: number | null;
    description: string | null;
    sourcePaymentId: number | null;
  }[];
  depositSnapshots: {
    contractId: number;
    oldFlag: boolean;
    newFlag: boolean;
    oldPostedAmount: number;
    newPostedAmount: number;
  }[];
}

/**
 * Only transfers whose vouchers can both be read. The foreign keys guarantee
 * the rows exist, so one that reads as absent belongs to a company outside the
 * user's scope: its transfer cannot be judged, and must never pass for broken.
 * Expects the aliases ict, fv and tv.
 */
export const bothTransferVouchersReadable = sql`(ict.from_voucher_id IS NULL OR fv.id IS NOT NULL)
  AND (ict.to_voucher_id IS NULL OR tv.id IS NOT NULL)`;
