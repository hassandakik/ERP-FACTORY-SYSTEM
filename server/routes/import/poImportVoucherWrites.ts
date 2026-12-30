import { db, type DbTransaction } from "../../db";
import { insertInfrastructureVoucherTx } from "../../services/accounting/infrastructureVoucherIdentity";
import {
  insertVoucherEntriesTx,
  type NewVoucherEntry,
} from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import { nonzeroPoImportEntries } from "./poImportPostingEntries";

type ImportEntry = Omit<NewVoucherEntry, "voucherId">;

export function poImportVoucherDescription(containerNumber: string, supplierName: string | undefined) {
  return `${containerNumber} ${supplierName || "Unknown"}`;
}

/** Keep the linked PO header for later editing, even when it has no money. */
export async function writePoImportEntriesTx(tx: DbTransaction, voucherId: number, entries: ImportEntry[]) {
  const nonzeroEntries = nonzeroPoImportEntries(entries);
  if (nonzeroEntries.length) {
    await insertVoucherEntriesTx(
      tx,
      nonzeroEntries.map((entry) => ({ voucherId, ...entry }))
    );
  }
}

/** A fully zero-cost PO has no intercompany liability and needs no parent journal. */
export async function postPoImportParentVoucher(
  voucherFields: Parameters<typeof insertInfrastructureVoucherTx>[1],
  source: Parameters<typeof insertInfrastructureVoucherTx>[2],
  fingerprint: Record<string, unknown>,
  entries: ImportEntry[]
) {
  const nonzeroEntries = nonzeroPoImportEntries(entries);
  if (!nonzeroEntries.length) return;

  return db.transaction(async (tx) => {
    const { voucher } = await insertInfrastructureVoucherTx(tx, voucherFields, source, {
      ...fingerprint,
      entries: nonzeroEntries,
    });
    await insertVoucherEntriesTx(
      tx,
      nonzeroEntries.map((entry) => ({ voucherId: voucher.id, ...entry }))
    );
    return voucher;
  });
}
