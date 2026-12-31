import { and, eq, isNull } from "drizzle-orm";
import { factoryWorkers, ledgerAccounts } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { ledgerRoleNameMatch } from "../accounting/ledgerRoleIdentity";
import { assertHistoricalLedgerBinding } from "../accounting/verifiedHistoricalLedgerRoles";
import { historicalWorkerExpense, historicalWorkerLedgerOwner, workerExpenseCode } from "./historicalWorkerLedgers";

type WorkerExpenseKind = "salary" | "bonus";

/** Shared by payroll generation and rebuild. Historical account codes are not
 * rewritten; newly created children receive immutable worker-ID codes. */
export async function resolveFactoryWorkerExpenseLedger(
  tx: DatabaseOrTransaction,
  companyId: number,
  workerId: number,
  workerName: string,
  parentId: number,
  kind: WorkerExpenseKind
): Promise<{ id: number }> {
  const validate = (account: typeof ledgerAccounts.$inferSelect) => {
    if (
      !account.active ||
      account.deletedAt != null ||
      account.parentId !== parentId ||
      !["Expense", "Indirect Expense", "Direct Expense"].includes(account.accountType)
    ) {
      throw new Error(
        `Invalid ${kind} expense ledger #${account.id} for worker #${workerId}; review its type and group.`
      );
    }
    return { id: account.id };
  };
  const historical = historicalWorkerExpense(companyId, workerId, parentId);
  if (historical) {
    const [account] = await tx
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.id, historical.id),
          eq(ledgerAccounts.code, historical.code)
        )
      );
    if (account) {
      assertHistoricalLedgerBinding(historical, account);
      return validate(account);
    }
  }
  const code = workerExpenseCode(workerId, kind);
  const findStable = async () => {
    const [account] = await tx
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code)));
    return account;
  };
  const stable = await findStable();
  if (stable) return validate(stable);

  // Legacy children outside the reviewed mapping retain the existing exact
  // name/audit fallback, but only under the proper group and only if the
  // worker name is unique. Never adopt a different reviewed worker's ledger.
  const label = `${kind === "salary" ? "Salary" : "Bonus"} Expense - ${workerName}`;
  const legacy = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.parentId, parentId),
        isNull(ledgerAccounts.deletedAt),
        ledgerRoleNameMatch(label)
      )
    );
  const candidates = legacy.filter((account) => {
    const owner = historicalWorkerLedgerOwner(companyId, account.id);
    return owner === undefined || owner === workerId;
  });
  if (candidates.length) {
    const sameName = await tx
      .select({ id: factoryWorkers.id, active: factoryWorkers.active })
      .from(factoryWorkers)
      .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.fullName, workerName)));
    if (candidates.length === 1 && sameName.length === 1 && sameName[0].id === workerId) {
      return validate(candidates[0]);
    }
    // When only this worker remains active, leave the shared historical
    // ledger untouched. Fall through to the worker-ID account below.
    const active = sameName.filter((worker) => worker.active);
    if (candidates.length !== 1 || sameName.length < 2 || active.length !== 1 || active[0].id !== workerId) {
      throw new Error(
        `Ambiguous historical ${kind} ledger for worker #${workerId}; an explicit worker mapping is required.`
      );
    }
  }

  // Include the stable worker identifier in new display labels to avoid two
  // different workers with equal names hitting the company/name constraint.
  await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code,
      parentId,
      accountType: "Expense",
      active: true,
      isHidden: false,
      name: `${label} (#${workerId})`,
    })
    .onConflictDoNothing();
  const created = await findStable();
  if (!created) throw new Error(`Could not provision ${kind} expense ledger for worker #${workerId}.`);
  return validate(created);
}
