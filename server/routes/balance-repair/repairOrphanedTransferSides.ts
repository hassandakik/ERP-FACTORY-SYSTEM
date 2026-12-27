import { guaranteeVoucherAmounts } from "./guaranteeVoucherAmounts";
// Extracted from ./apply.ts
import type { Request } from "express";
import { propertyContracts, vouchers, voucherEntries, interCompanyTransfers } from "../../../shared/schema";
import { eq, sql } from "drizzle-orm";
import { ApplySnapshot, bothTransferVouchersReadable } from "../../services/balance-repair/_helpers";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { ORPHAN_RETIREMENT_REASON } from "../../services/balance-repair/undoScope";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../services/accounting/voucher-retirement/voucherRetirement";
import { loadTransferRow } from "../../services/balance-repair/repairRun";
import type { StoredTransferRow } from "../../services/balance-repair/repairRunHelpers";
import type { DbTransaction } from "../../db";
import type { repairMissingVoucherEntries } from "../../services/balance-repair/repairMissingVoucherEntries";

export async function repairOrphanedTransferSides(
  { contracts }: Pick<Awaited<ReturnType<typeof repairMissingVoucherEntries>>, "contracts">,
  { tx, companyId, snapshot, deletedTransferRows, req }: OrphanedTransferRepair
) {
  // ── 3. Fix orphaned transfer sides ────────────────────────────────────
  // Delete the orphaned voucher (and its entries) and the transfer link.
  const transferRows = await findTransferVoucher(tx, companyId);

  for (const row of resultRows<{
    id: number;
    transfer_type: string;
    from_company_id: number;
    to_company_id: number;
    transfer_date: string;
    amount: string | null;
    from_ledger_account_id: number;
    to_ledger_account_id: number;
    from_voucher_id: number | null;
    to_voucher_id: number | null;
    description: string | null;
    source_payment_id: number | null;
    from_deleted: string | null;
    to_deleted: string | null;
    from_entry_count: string | number | null;
    to_entry_count: string | number | null;
  }>(transferRows)) {
    const classifyBrokenTransfer = () => {
      const fromBroken = !!row.from_deleted || Number(row.from_entry_count ?? 0) === 0;
      const toBroken = !!row.to_deleted || Number(row.to_entry_count ?? 0) === 0;
      const fromExists = !!row.from_voucher_id;
      const toExists = !!row.to_voucher_id;

      const isOrphaned = (fromBroken && toExists && !toBroken) || (toBroken && fromExists && !fromBroken);
      return { isOrphaned, fromBroken };
    };
    const { isOrphaned, fromBroken } = classifyBrokenTransfer();
    if (!isOrphaned) continue;

    // Save snapshot of the transfer record before deleting
    const getOrphanContext = () => {
      const transferSnap = {
        id: Number(row.id),
        transferType: row.transfer_type,
        fromCompanyId: Number(row.from_company_id),
        toCompanyId: Number(row.to_company_id),
        transferDate: row.transfer_date,
        amount: String(row.amount),
        fromLedgerAccountId: Number(row.from_ledger_account_id),
        toLedgerAccountId: Number(row.to_ledger_account_id),
        fromVoucherId: row.from_voucher_id ? Number(row.from_voucher_id) : null,
        toVoucherId: row.to_voucher_id ? Number(row.to_voucher_id) : null,
        description: row.description ?? null,
        sourcePaymentId: row.source_payment_id ? Number(row.source_payment_id) : null,
      };

      // Save the orphaned voucher's data for undo
      const orphanedVid = fromBroken ? Number(row.from_voucher_id) : Number(row.to_voucher_id);
      const sideCompanyId = fromBroken ? Number(row.from_company_id) : Number(row.to_company_id);
      return { orphanedVid, sideCompanyId, transferSnap };
    };
    const { orphanedVid, sideCompanyId, transferSnap } = getOrphanContext();
    const [orphVoucher] = await tx.select().from(vouchers).where(eq(vouchers.id, orphanedVid));
    // A side naming a voucher of some other company is corrupt data, not
    // an orphan: leave the transfer and that voucher untouched.
    if (orphVoucher && orphVoucher.companyId !== sideCompanyId) continue;
    const orphEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, orphanedVid));

    // A voucher that was already soft-deleted stays as it is: retiring it
    // again and naming it in the snapshot would let undo bring a voucher
    // deleted on purpose back to life.
    const createOrphanRetirement = () => {
      const retireOrphan = !!orphVoucher && orphVoucher.deletedAt === null;
      if (retireOrphan) {
        snapshot.orphanedVouchersDeleted.push({
          id: orphanedVid,
          voucherNumber: orphVoucher.voucherNumber,
          companyId: orphVoucher.companyId,
          totalAmount: String(orphVoucher.totalAmount ?? "0"),
          voucherType: orphVoucher.voucherType,
          voucherDate: String(orphVoucher.voucherDate ?? row.transfer_date),
          description: orphVoucher.description ?? null,
          entries: orphEntries.map((e) => ({
            ledgerAccountId: e.ledgerAccountId,
            debitAmount: String(e.debitAmount),
            creditAmount: String(e.creditAmount),
            narration: e.narration ?? null,
          })),
        });
      }
      return retireOrphan;
    };
    const retireOrphan = createOrphanRetirement();
    snapshot.transfersDeleted.push(transferSnap);
    deletedTransferRows.push(await loadTransferRow(tx, Number(row.id)));

    // Transfer row first, then the orphaned voucher. Wave 16 (A): the
    // voucher is retired (soft delete with its lines, audited, number
    // released), not hard-deleted.
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, Number(row.id)));
    if (retireOrphan) {
      await retireVouchersTx(tx, {
        companyId: orphVoucher.companyId,
        voucherIds: [orphanedVid],
        reason: ORPHAN_RETIREMENT_REASON,
        actor: sessionRetirementActor(req),
      });
    }
  }

  // ── 4. Fix deposit flags ──────────────────────────────────────────────
  const guarRows2 = await tx.execute(guaranteeVoucherAmounts(companyId));
  const guarContractIds2 = new Set<number>();
  const guarAmountMap2 = new Map<number, Decimal>();
  for (const row of resultRows(guarRows2)) {
    formatVoucherReference(row, guarContractIds2, guarAmountMap2);
  }
  for (const c of contracts) {
    const repairGuarantee = async () => {
      const gAmt = toMoney(c.guaranteeAmount).toNumber();
      const flagOn = c.guaranteePostedToStatement;
      const hasVouc = guarContractIds2.has(c.id);
      const postedAmtExact = toMoney(c.guaranteePostedAmount ?? String(gAmt));
      const postedAmt = postedAmtExact.toNumber();
      const voucherAmtExact = guarAmountMap2.get(c.id) ?? new MoneyDecimal(0);
      const voucherAmt = voucherAmtExact.toNumber();

      if (flagOn && !hasVouc) {
        // Reset flag — no voucher entry exists, UI was showing green incorrectly
        snapshot.depositSnapshots.push({
          contractId: c.id,
          oldFlag: true,
          newFlag: false,
          oldPostedAmount: postedAmt,
          newPostedAmount: 0,
        });
        await tx
          .update(propertyContracts)
          .set({ guaranteePostedToStatement: false, guaranteePostedAmount: "0" })
          .where(eq(propertyContracts.id, c.id));
      } else if (!flagOn && hasVouc && gAmt > 0) {
        // Set flag — voucher exists, just the contract flag was stale
        snapshot.depositSnapshots.push({
          contractId: c.id,
          oldFlag: false,
          newFlag: true,
          oldPostedAmount: 0,
          newPostedAmount: gAmt,
        });
        await tx
          .update(propertyContracts)
          .set({ guaranteePostedToStatement: true, guaranteePostedAmount: String(gAmt) })
          .where(eq(propertyContracts.id, c.id));
      } else if (flagOn && hasVouc && voucherAmtExact.minus(postedAmtExact).abs().gt("0.01")) {
        // Sync amount on contract to match actual voucher amount
        snapshot.depositSnapshots.push({
          contractId: c.id,
          oldFlag: true,
          newFlag: true,
          oldPostedAmount: postedAmt,
          newPostedAmount: voucherAmt,
        });
        await tx
          .update(propertyContracts)
          .set({ guaranteePostedAmount: voucherAmtExact.toFixed(2) })
          .where(eq(propertyContracts.id, c.id));
      }
    };
    await repairGuarantee();
  }
}

function formatVoucherReference(
  row: Record<string, unknown>,
  guarContractIds2: Set<number>,
  guarAmountMap2: Map<number, Decimal>
) {
  const parts = String(row.voucher_number ?? "").split("-");
  const cid = parseInt(parts[parts.length - 1]);
  if (!isNaN(cid)) {
    guarContractIds2.add(cid);
    guarAmountMap2.set(cid, toMoney(row.total_amount as string));
  }
}

function findTransferVoucher(tx: DbTransaction, companyId: number) {
  return tx.execute(sql`
            SELECT
              ict.id, ict.transfer_type, ict.from_company_id, ict.to_company_id,
              ict.transfer_date, ict.amount, ict.from_ledger_account_id, ict.to_ledger_account_id,
              ict.from_voucher_id, ict.to_voucher_id, ict.description, ict.source_payment_id,
              fv.deleted_at AS from_deleted,
              tv.deleted_at AS to_deleted,
              (SELECT COUNT(*) FROM voucher_entries ve WHERE ve.voucher_id = ict.from_voucher_id) AS from_entry_count,
              (SELECT COUNT(*) FROM voucher_entries ve WHERE ve.voucher_id = ict.to_voucher_id)   AS to_entry_count
            FROM inter_company_transfers ict
            LEFT JOIN vouchers fv ON fv.id = ict.from_voucher_id
            LEFT JOIN vouchers tv ON tv.id = ict.to_voucher_id
            WHERE (ict.from_company_id = ${companyId} OR ict.to_company_id = ${companyId})
            AND ${bothTransferVouchersReadable}
          `);
}

type OrphanedTransferRepair = {
  tx: DbTransaction;
  companyId: number;
  snapshot: ApplySnapshot;
  deletedTransferRows: StoredTransferRow[];
  req: Request;
};
