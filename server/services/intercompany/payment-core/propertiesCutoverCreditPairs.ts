import { inArray, or } from "drizzle-orm";
import { ledgerAccounts, intercompanyAccountLinks } from "@shared/schema";
import { type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";

export async function ensureExactCreditPair(
  tx: DbTransaction,
  sourceCompanyId: number,
  sourceLedgerAccountId: number,
  destCompanyId: number,
  destLedgerAccountId: number,
  label: string
) {
  const ids = [sourceLedgerAccountId, destLedgerAccountId];
  const rows = await tx
    .select()
    .from(intercompanyAccountLinks)
    .where(
      or(
        inArray(intercompanyAccountLinks.sourceLedgerAccountId, ids),
        inArray(intercompanyAccountLinks.destLedgerAccountId, ids)
      )
    )
    .for("update");
  const exact = (r: (typeof rows)[number]) =>
    r.active &&
    ((r.sourceCompanyId === sourceCompanyId &&
      r.sourceLedgerAccountId === sourceLedgerAccountId &&
      r.destCompanyId === destCompanyId &&
      r.destLedgerAccountId === destLedgerAccountId) ||
      (r.destCompanyId === sourceCompanyId &&
        r.destLedgerAccountId === sourceLedgerAccountId &&
        r.sourceCompanyId === destCompanyId &&
        r.sourceLedgerAccountId === destLedgerAccountId));
  if (rows.some((r) => !exact(r))) throw new Error("Credit account already linked to another pair or inactive link");
  if (rows.length) return rows.map((r) => r.id).sort((a, b) => a - b)[0];
  const [link] = await tx
    .insert(intercompanyAccountLinks)
    .values({ sourceCompanyId, sourceLedgerAccountId, destCompanyId, destLedgerAccountId, label, active: true })
    .returning({ id: intercompanyAccountLinks.id });
  return link.id;
}

export async function newZeroOpeningCredit(
  tx: DbTransaction,
  companyId: number,
  code: string,
  name: string,
  accountType: "Asset" | "Liability"
) {
  await assertTransactionCompanyScope(tx, companyId);
  const [row] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code,
      name,
      accountType,
      active: true,
      openingBalance: "0.00",
      openingBalanceSide: accountType === "Asset" ? "Dr" : "Cr",
    })
    .returning({ id: ledgerAccounts.id });
  return row.id;
}
