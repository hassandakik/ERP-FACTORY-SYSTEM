// Extracted from ./permanent-delete.ts: per-type delete handlers.
import { db } from "../../../db";

import { voucherEntries, fiscalPeriodClosures, bankAccounts, suppliers, ledgerAccounts } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";

import {
  CLOSING_VOUCHER_MESSAGE,
  PermanentDeleteRefused,
  ACCOUNT_HAS_HISTORY_MESSAGE,
  hasOpening,
  firstFound,
} from "../../../services/admin/deleted-items/permanent-delete-helpers";
import type { Request, Response } from "express";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { PermanentDeleteStepResult } from "./permanentDeleteCasesHelpers";

import { purgeLocation } from "../../../services/admin/deleted-items/purgeLocation";
import { purgeVoucher } from "../../../services/admin/deleted-items/purgeVoucher";
export {
  permanentDeleteCustomer,
  permanentDeleteEmployee,
  permanentDeleteStockItem,
} from "./permanentDeleteCasesHelpers";

export async function permanentDeleteVoucher({
  pd1,
  res,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  res: Response;
  req: Request;
}) {
  const { itemId, companyId } = pd1;
  // A fiscal close's journal is referenced by its closure row. Deleting
  // that row would silently reopen the period, so refuse instead.
  const [closure] = await db
    .select({ id: fiscalPeriodClosures.id })
    .from(fiscalPeriodClosures)
    .where(eq(fiscalPeriodClosures.closingVoucherId, itemId))
    .limit(1);
  if (closure) {
    return {
      done: true as const,
      value: { done: true as const, value: res.status(409).json({ message: CLOSING_VOUCHER_MESSAGE }) },
    };
  }

  // One transaction: the voucher, its lines and every unlinked
  // reference go together, or nothing changes.
  await purgeVoucher({ itemId, companyId, sessionUserId: req.session.userId, sessionUsername: req.session.username });

  return { done: false as const };
}

export async function permanentDeleteBankAccount({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { removeOne, itemId, companyId } = pd1;
  await removeOne(
    bankAccounts,
    "bank_accounts",
    (tx) => tx.delete(bankAccounts).where(and(eq(bankAccounts.id, itemId), eq(bankAccounts.companyId, companyId))),
    async (tx, row) => {
      if (
        hasOpening(row) ||
        (await firstFound(tx, [sql`SELECT 1 FROM ${voucherEntries} WHERE ${voucherEntries.bankAccountId} = ${itemId}`]))
      ) {
        throw new PermanentDeleteRefused(ACCOUNT_HAS_HISTORY_MESSAGE);
      }
    }
  );
}

export async function permanentDeleteSupplier({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { removeOne, itemId, companyId } = pd1;
  // Wave 18 (B): the active company's supplier only; refused while any
  // voucher line names it or its opening is not zero.
  await removeOne(
    suppliers,
    "suppliers",
    (tx) =>
      tx
        .delete(companyScopedSuppliers)
        .where(and(eq(companyScopedSuppliers.id, itemId), eq(companyScopedSuppliers.companyId, companyId))),
    async (tx, row) => {
      if (
        hasOpening(row) ||
        (await firstFound(tx, [sql`SELECT 1 FROM ${voucherEntries} WHERE ${voucherEntries.supplierId} = ${itemId}`]))
      ) {
        throw new PermanentDeleteRefused(ACCOUNT_HAS_HISTORY_MESSAGE);
      }
    }
  );
}

export async function permanentDeleteLedgerAccount({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { removeOne, itemId, companyId } = pd1;
  // Wave 18 (B): refused while any voucher line (live or deleted voucher)
  // names the account or its opening is not zero.
  await removeOne(
    ledgerAccounts,
    "ledger_accounts",
    (tx) =>
      tx.delete(ledgerAccounts).where(and(eq(ledgerAccounts.id, itemId), eq(ledgerAccounts.companyId, companyId))),
    async (tx, row) => {
      if (
        hasOpening(row) ||
        (await firstFound(tx, [
          sql`SELECT 1 FROM ${voucherEntries} WHERE ${voucherEntries.ledgerAccountId} = ${itemId}`,
        ]))
      ) {
        throw new PermanentDeleteRefused(ACCOUNT_HAS_HISTORY_MESSAGE);
      }
    }
  );
}

export async function permanentDeleteLocation({
  pd1,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  req: Request;
}) {
  const { itemId, companyId } = pd1;
  // Wave 16 (A): refused while any inventory row of the location holds
  // a quantity or a value; the stock (and the ledger's inventory)
  // would lose its location. One transaction, audited.
  await purgeLocation({ itemId, companyId, sessionUserId: req.session.userId, sessionUsername: req.session.username });
}
