import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { bankAccounts, ledgerAccounts } from "@shared/schema";
import { knownError, knownErrorReply } from "../../../lib/knownErrorReply";
import { privilegedRequestBudget } from "../../../middleware/privilegedEndpointSecurity";
import { PostingValidationError } from "../../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { GoldenCoastPhase9WithdrawalError } from "../../accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import type { DbLike } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { GoldenCoastPhase9RouteError } from "./spGoldenCoastHassanSavingsWithdrawalHelpers";

export const postingDependencies = createDatabasePostingDependencies();
export const phase9RequestBudget = privilegedRequestBudget({ maxBodyBytes: 16 * 1024, maxCollectionItems: 10 });

export async function listPaymentAccounts(conn: DbLike, companyId: number) {
  const [ledgerRows, bankRows] = await Promise.all([
    conn
      .select({ id: ledgerAccounts.id, name: ledgerAccounts.name, accountType: ledgerAccounts.accountType })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt),
          inArray(ledgerAccounts.accountType, ["Cash", "Bank"])
        )
      )
      .orderBy(asc(ledgerAccounts.name)),
    conn
      .select({ id: bankAccounts.id, name: bankAccounts.name })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.active, true), isNull(bankAccounts.deletedAt)))
      .orderBy(asc(bankAccounts.name)),
  ]);
  return [
    ...ledgerRows.map((row) => ({
      kind: "ledger" as const,
      id: Number(row.id),
      name: row.name,
      type: row.accountType,
    })),
    ...bankRows.map((row) => ({ kind: "bank" as const, id: Number(row.id), name: row.name, type: "Bank Account" })),
  ];
}

export const respondKnownError = knownErrorReply(
  [
    knownError(GoldenCoastPhase9RouteError),
    knownError(GoldenCoastPhase9WithdrawalError, {
      conflicts: ["GC_PHASE9_WITHDRAWAL_EXCEEDS_SAVINGS", "GC_PHASE9_BALANCE_INVALID"],
    }),
    knownError(PostingValidationError, { status: 400 }),
  ],
  { closedPeriod: true }
);
