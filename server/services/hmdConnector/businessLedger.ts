import { and, eq, isNull, inArray } from "drizzle-orm";
import type { PoolClient } from "pg";
import { ledgerAccounts, users, userCompanyRoles, type LedgerAccount } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import { createLedgerAccountTx, parseLedgerAccountInput } from "../../routes/ledger/ledgerAccountCreate";
import { updateLedgerAccountTx } from "../../routes/ledger/ledgerAccountUpdate";
import { isSystemResolvedAccountCode } from "../accounting/system-accounts/systemAccounts";
import { logAudit } from "../../routes/helpers/_helpers";
import { connectorTransaction } from "./connectorTransaction";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";

const name = { type: "string", minLength: 1, maxLength: 150 } as const;
const accountId = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
export const ledgerSchemas = {
  create: closedObject({
    name,
    code: { type: "string", minLength: 1, maxLength: 50 },
    accountType: {
      type: "string",
      maxLength: 30,
      enum: ["Asset", "Liability", "Equity", "Income", "Expense", "Direct Expense", "Indirect Expense"],
    },
  }),
  edit: closedObject({ accountId, name }),
  delete: closedObject({ accountId }),
};
export type Change = keyof typeof ledgerSchemas;
type Tx = ReturnType<typeof connectorTransaction>;
function conflict(): never {
  throw new SecurityFault("approval_conflict");
}
function scope(companyId: number, id: number) {
  return and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, id));
}
export function administrator(tx: Tx, companyId: number, userId: string) {
  return companyActor(tx, companyId, userId, ["Admin"]);
}
export function preStockRemovalActor(tx: Tx, companyId: number, userId: string) {
  return companyActor(tx, companyId, userId, ["Admin", "Owner"]);
}
export async function companyActor(tx: Tx, companyId: number, userId: string, roles: string[]) {
  const [u] = await tx
    .select({ username: users.username, role: userCompanyRoles.role })
    .from(users)
    .innerJoin(userCompanyRoles, eq(users.id, userCompanyRoles.userId))
    .where(
      and(
        eq(users.id, userId),
        eq(users.active, true),
        eq(userCompanyRoles.companyId, companyId),
        inArray(userCompanyRoles.role, roles)
      )
    )
    .for("share");
  if (!u || pcLocalEntryMode()) throw new SecurityFault("access_denied");
  return { userId, username: u.username, role: u.role };
}
async function retire(tx: Tx, before: LedgerAccount, actor: Awaited<ReturnType<typeof administrator>>) {
  const { companyId, id, name, code, accountType, subType, openingBalance, openingBalanceSide } = before;
  const [row] = await tx
    .update(ledgerAccounts)
    .set({ active: false, deletedAt: new Date() })
    .where(and(scope(companyId, id), isNull(ledgerAccounts.deletedAt)))
    .returning();
  if (!row) conflict();
  await logAudit(
    {
      ...actor,
      companyId,
      action: "delete",
      tableName: "ledger_accounts",
      recordId: id,
      recordIdentifier: name,
      changes: {
        name: { old: name },
        code: { old: code },
        accountType: { old: accountType },
        subType: { old: subType || null },
        openingBalance: { old: openingBalance || "0" },
        openingBalanceSide: { old: openingBalanceSide || null },
      },
    },
    tx
  );
  return row;
}
async function target(db: PoolClient, companyId: number, id: number, remove: boolean) {
  const [row] = await connectorTransaction(db).select().from(ledgerAccounts).where(scope(companyId, id)).for("update");
  if (!row || row.deletedAt || !row.active || row.isHidden || isSystemResolvedAccountCode(row.code)) conflict();
  if (remove) {
    const used = await db.query(
      "select 1 from voucher_entries where company_id=$1 and ledger_account_id=$2 union all select 1 from ledger_accounts where company_id=$1 and parent_id=$2 and deleted_at is null limit 1",
      [companyId, id]
    );
    if (used.rowCount || Number(row.openingBalance) !== 0 || row.openingBalanceNativeAmount != null) conflict();
  }
  return row;
}
async function loadAccountChange(db: PoolClient, employeeId: string, companyId: number, action: Change, request: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, employeeId);
  const data = request as Record<string, string | number>;
  const before = action === "create" ? null : await target(db, companyId, Number(data.accountId), action === "delete");
  const next = before ? null : parseLedgerAccountInput({ ...data, companyId });
  const code = before?.code ?? next?.code;
  const title = action === "delete" ? before?.name : String(data.name);
  const invalidAccountIdentity = () =>
    !title || !code || title.trim() !== title || code.trim() !== code || isSystemResolvedAccountCode(code);
  if (!code || !title || invalidAccountIdentity()) conflict();
  return { tx, actor, before, next, code, title };
}
export async function ledgerPlan(db: PoolClient, employeeId: string, companyId: number, action: Change, request: Json) {
  const { tx, actor, before, next, code, title } = await loadAccountChange(db, employeeId, companyId, action, request);
  if (action !== "delete") {
    const duplicate = await db.query(
      "select 1 from ledger_accounts where company_id=$1 and deleted_at is null and (name=$2 or code=$3) and id<>$4 limit 1",
      [companyId, title, code, before?.id ?? 0]
    );
    if (duplicate.rowCount || title === before?.name) conflict();
  }
  const summary = {
    code,
    previousName: before?.name ?? null,
    name: title,
    accountType: before?.accountType ?? next?.accountType ?? null,
  };
  async function apply() {
    const row = next ? await createLedgerAccountTx(tx, next, actor) : before ? await change(before) : conflict();
    const [saved] = await tx.select().from(ledgerAccounts).where(scope(companyId, row.id));
    const removed = action === "delete";
    if (
      !saved ||
      saved.name !== title ||
      saved.code !== code ||
      saved.accountType !== summary.accountType ||
      !!saved.deletedAt !== removed ||
      saved.active === removed
    )
      conflict();
    return "ledger-" + action + "-" + companyId + "-" + saved.id;
  }
  async function change(old: LedgerAccount) {
    if (action === "delete") return retire(tx, old, actor);
    return updateLedgerAccountTx(tx, { accountId: old.id, companyId, input: { name: title }, actor, role: "Admin" });
  }
  return { summary, revision: JSON.stringify(before), apply };
}
