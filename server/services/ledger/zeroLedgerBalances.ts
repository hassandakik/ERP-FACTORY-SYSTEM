import { db } from "../../db";
import { fiscalPeriodClosures, ledgerAccounts } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { ZeroBalancesRefusal, ZERO_BALANCES_AFTER_CLOSE_MESSAGE } from "./zeroBalancesRules";
import { writeAuditEvent } from "../audit/auditService";

interface ZeroLedgerBalancesInput {
  companyId: number;
  requestedIds: number[];
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function zeroLedgerBalances({
  companyId,
  requestedIds,
  sessionUserId,
  sessionUsername,
}: ZeroLedgerBalancesInput) {
  return db.transaction(async (tx) => {
    const [closure] = await tx
      .select({ id: fiscalPeriodClosures.id })
      .from(fiscalPeriodClosures)
      .where(and(eq(fiscalPeriodClosures.companyId, companyId), eq(fiscalPeriodClosures.status, "CLOSED")))
      .limit(1);
    if (closure) throw new ZeroBalancesRefusal(409, ZERO_BALANCES_AFTER_CLOSE_MESSAGE);

    // Only this company's accounts, locked so the audited old values are the ones replaced.
    const accounts = await tx
      .select({
        id: ledgerAccounts.id,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        openingBalance: ledgerAccounts.openingBalance,
        openingBalanceSide: ledgerAccounts.openingBalanceSide,
      })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), inArray(ledgerAccounts.id, requestedIds)))
      .for("update");
    if (accounts.length === 0) throw new ZeroBalancesRefusal(400, "No valid accounts found");

    await tx
      .update(ledgerAccounts)
      .set({ openingBalance: "0" })
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          inArray(
            ledgerAccounts.id,
            accounts.map((account) => account.id)
          )
        )
      );

    // Inside the transaction: the zeroing is refused if its audit cannot be written.
    await writeAuditEvent(
      {
        userId: sessionUserId,
        username: sessionUsername || "unknown",
        companyId,
        action: "update",
        tableName: "ledger_accounts",
        recordId: null,
        recordIdentifier: "zero-opening-balances",
        changes: {
          openingBalances: {
            old: accounts.map((account) => ({
              id: account.id,
              code: account.code,
              name: account.name,
              openingBalance: account.openingBalance ?? "0",
              openingBalanceSide: account.openingBalanceSide ?? null,
            })),
            new: accounts.map((account) => ({ id: account.id, openingBalance: "0" })),
          },
          accountCount: { new: accounts.length },
        },
      },
      tx
    );
    return accounts.length;
  });
}
