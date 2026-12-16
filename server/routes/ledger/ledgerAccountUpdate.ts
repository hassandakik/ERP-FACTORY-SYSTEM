/**
 * One edit of a ledger account on the caller's transaction: the one way the
 * live route (PUT /api/ledger-accounts/:id) and the replay of an edit made
 * offline on a PC (server/edge/ledgerAccountEditApply.ts) change one.
 * The account is locked, the code/active and system-account rules are judged
 * against the editor's role, the history rules applied, a linked customer's
 * opening kept in step, and the audit rows written. Refusals keep the live
 * route's statuses and bodies (LedgerAccountUpdateRefusal); the history and
 * parent rules throw their own errors.
 */
import type { DbTransaction } from "../../db";
import { logAudit } from "../helpers/_helpers";
import { customers, ledgerAccounts, updateLedgerAccountSchema, type LedgerAccount } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import { buildAuditChanges } from "../../services/audit";
import { defaultOpeningSide } from "../../services/accounting/account/accountClassification";
import { isSystemResolvedAccountCode } from "../../services/accounting/system-accounts/systemAccounts";
import {
  ACCOUNT_HISTORY_EDIT_ROLES,
  assertAccountChangeAllowed,
  countAccountLines,
  lockAccountRow,
} from "../../services/accounting/account/accountHistoryPolicy";
import {
  LEDGER_ACCOUNT_CODE_ACTIVE_FORBIDDEN_CODE,
  LEDGER_ACCOUNT_CODE_ACTIVE_FORBIDDEN_MESSAGE,
  LEDGER_ACCOUNT_DELETE_VIA_EDIT_CODE,
  LEDGER_ACCOUNT_DELETE_VIA_EDIT_MESSAGE,
  SYSTEM_ACCOUNT_CODE_RESERVED_CODE,
  SYSTEM_ACCOUNT_CODE_RESERVED_MESSAGE,
  SYSTEM_ACCOUNT_RENAME_FORBIDDEN_CODE,
  SYSTEM_ACCOUNT_RENAME_FORBIDDEN_MESSAGE,
  VALID_LEDGER_SUBTYPES,
} from "./ledgerParentErrorResponse";

export class LedgerAccountUpdateRefusal extends Error {
  constructor(
    readonly status: number,
    readonly body: { message: string; code?: string }
  ) {
    super(body.message);
    this.name = "LedgerAccountUpdateRefusal";
  }
}

export async function updateLedgerAccountTx(
  tx: DbTransaction,
  edit: {
    companyId: number;
    accountId: number;
    input: unknown;
    role: string | null;
    actor: { userId: string; username: string };
  }
): Promise<LedgerAccount> {
  const { companyId, accountId, role, actor } = edit;
  const input = edit.input as Record<string, unknown> | null | undefined;
  // Verify account exists and belongs to current company
  const [existingAccount] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, accountId));
  if (!existingAccount) {
    throw new LedgerAccountUpdateRefusal(404, { message: "Account not found" });
  }
  if (existingAccount.companyId !== companyId) {
    throw new LedgerAccountUpdateRefusal(403, {
      message: "Access denied: Account belongs to a different company",
    });
  }

  // Wave 18 (B): deletedAt is never written by an edit (the delete route
  // retires and audits an account); code and active are Admin/Owner only,
  // and a code the system resolves accounts by cannot be taken or given up.
  const parsed = parseLedgerInput(input, accountId);

  const validateCodeChange = () => {
    const codeChanges = parsed.code !== undefined && parsed.code !== existingAccount.code;
    const activeChanges = parsed.active !== undefined && parsed.active !== existingAccount.active;
    if ((codeChanges || activeChanges) && !ACCOUNT_HISTORY_EDIT_ROLES.has(String(role ?? ""))) {
      throw new LedgerAccountUpdateRefusal(403, {
        message: LEDGER_ACCOUNT_CODE_ACTIVE_FORBIDDEN_MESSAGE,
        code: LEDGER_ACCOUNT_CODE_ACTIVE_FORBIDDEN_CODE,
      });
    }
    if (
      codeChanges &&
      (isSystemResolvedAccountCode(parsed.code) || isSystemResolvedAccountCode(existingAccount.code))
    ) {
      throw new LedgerAccountUpdateRefusal(409, {
        message: SYSTEM_ACCOUNT_CODE_RESERVED_MESSAGE,
        code: SYSTEM_ACCOUNT_CODE_RESERVED_CODE,
      });
    }
  };
  validateCodeChange();

  // The account code (not the display name) is the stable accounting identity.
  // Permit an audited system-account rename for privileged roles while still
  // refusing duplicate names within the company.
  if (parsed.name !== undefined && parsed.name.trim() !== existingAccount.name.trim()) {
    const validateSystemAccount = () => {
      if (isSystemResolvedAccountCode(existingAccount.code) && !ACCOUNT_HISTORY_EDIT_ROLES.has(String(role ?? ""))) {
        throw new LedgerAccountUpdateRefusal(403, {
          message: SYSTEM_ACCOUNT_RENAME_FORBIDDEN_MESSAGE,
          code: SYSTEM_ACCOUNT_RENAME_FORBIDDEN_CODE,
        });
      }
    };
    validateSystemAccount();
    const [sameName] = await tx
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.name, parsed.name),
          eq(ledgerAccounts.companyId, companyId),
          isNull(ledgerAccounts.deletedAt)
        )
      );
    if (sameName && sameName.id !== accountId) {
      throw new LedgerAccountUpdateRefusal(400, {
        message: "Duplicate ledger: A ledger account with this name already exists",
      });
    }
  }

  // Check for duplicate code if code is being changed
  if (parsed.code && parsed.code !== existingAccount.code) {
    const [duplicate] = await tx
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.code, parsed.code),
          eq(ledgerAccounts.companyId, companyId),
          isNull(ledgerAccounts.deletedAt)
        )
      );
    if (duplicate) {
      throw new LedgerAccountUpdateRefusal(400, { message: "Ledger account code already exists" });
    }
  }

  // Validate opening balance amount and side must both be present or both absent
  const hasBalance = parsed.openingBalance && !toMoney(parsed.openingBalance).isZero();
  const hasSide = parsed.openingBalanceSide && (parsed.openingBalanceSide as string) !== "";

  const mapLedgerFields = () => {
    if (hasBalance && !hasSide) {
      throw new LedgerAccountUpdateRefusal(400, { message: "Opening balance requires Dr/Cr side" });
    }

    // Validate subType based on accountType if accountType is being updated
    const accountType = parsed.accountType || existingAccount.accountType;
    if (parsed.subType && parsed.subType !== "Group" && VALID_LEDGER_SUBTYPES[accountType]) {
      const allowedAccountTypes = parsed.subType === "sp_payable" ? ["Liability", "Accounts Payable"] : [accountType];
      if (!VALID_LEDGER_SUBTYPES[accountType].includes(parsed.subType) || !allowedAccountTypes.includes(accountType)) {
        throw new LedgerAccountUpdateRefusal(400, {
          message: `Invalid subType "${parsed.subType}" for accountType "${accountType}". Valid options: ${VALID_LEDGER_SUBTYPES[accountType].join(", ")}`,
        });
      }
    }

    // Atomic: ledger update + reverse-sync to linked customer must succeed
    // together or both roll back. Wave 16 (B): the account is locked, the
    // history rules applied (an account with posted lines changes its opening
    // only by an Admin or Owner, keeps its type category and its company),
    // and the audit row is written in the same transaction.
    const updates: Partial<typeof parsed> = { ...parsed };
    return updates;
  };
  const updates = mapLedgerFields();
  delete updates.id;
  delete updates.deletedAt;
  if (updates.companyId === existingAccount.companyId) delete updates.companyId;
  {
    await lockAccountRow(tx, "ledger_accounts", accountId);
    const [before] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, accountId));
    if (!before) throw new Error("Account not found");
    const after = { ...before, ...updates };
    assertAccountChangeAllowed({
      role: role,
      lines: await countAccountLines(tx, [["ledger_account_id", accountId]]),
      opening: {
        before: { amount: before.openingBalance, side: before.openingBalanceSide },
        after: { amount: after.openingBalance, side: after.openingBalanceSide },
        defaultSide: defaultOpeningSide(before.accountType) ?? "Dr",
      },
      type: {
        before: { accountType: before.accountType, subType: before.subType },
        after: { accountType: after.accountType, subType: after.subType },
      },
      company: { before: before.companyId, after: updates.companyId },
    });

    const [updated] = await tx.update(ledgerAccounts).set(updates).where(eq(ledgerAccounts.id, accountId)).returning();

    if (parsed.openingBalance !== undefined || parsed.openingBalanceSide !== undefined) {
      const [linkedCust] = await tx
        .select({
          id: customers.id,
          legalName: customers.legalName,
          openingBalance: customers.openingBalance,
          openingBalanceSide: customers.openingBalanceSide,
        })
        .from(customers)
        .where(eq(customers.ledgerAccountId, accountId))
        .limit(1);
      if (linkedCust) {
        const buildAccountUpdate = () => {
          const update: { openingBalance?: string; openingBalanceSide?: string } = {};
          if (parsed.openingBalance !== undefined) {
            update.openingBalance = updated.openingBalance ?? "0";
          }
          if (parsed.openingBalanceSide !== undefined) {
            update.openingBalanceSide = updated.openingBalanceSide ?? "Dr";
          }
          return update;
        };
        const update = buildAccountUpdate();
        if (Object.keys(update).length > 0) {
          const changes = buildAuditChanges(linkedCust, { ...linkedCust, ...update }, [
            "openingBalance",
            "openingBalanceSide",
          ]);
          await tx.update(customers).set(update).where(eq(customers.id, linkedCust.id));
          if (Object.keys(changes).length > 0) {
            await logAudit(
              {
                userId: actor.userId,
                username: actor.username,
                companyId: companyId,
                action: "update",
                tableName: "customers",
                recordId: linkedCust.id,
                recordIdentifier: linkedCust.legalName,
                changes,
              },
              tx
            );
          }
        }
      }
    }

    await logAudit(
      {
        userId: actor.userId,
        username: actor.username,
        companyId: companyId,
        action: "update",
        tableName: "ledger_accounts",
        recordId: updated.id,
        recordIdentifier: updated.name,
        changes: buildAuditChanges(before, updated, [
          "name",
          "code",
          "companyId",
          "accountType",
          "subType",
          "parentId",
          "openingBalance",
          "openingBalanceSide",
          "openingBalanceCurrency",
          "openingBalanceHistoricalRate",
          "openingBalanceBaseAmount",
          "active",
        ]),
      },
      tx
    );
    return updated;
  }
}

function parseLedgerInput(input: Record<string, unknown> | null | undefined, accountId: number) {
  if (input && typeof input === "object" && "deletedAt" in input) {
    throw new LedgerAccountUpdateRefusal(400, {
      message: LEDGER_ACCOUNT_DELETE_VIA_EDIT_MESSAGE,
      code: LEDGER_ACCOUNT_DELETE_VIA_EDIT_CODE,
    });
  }

  const parsed = updateLedgerAccountSchema.parse({
    ...input,
    id: accountId,
  });

  // A partial edit must only write fields explicitly supplied by the caller.
  // Defaults from the insert-derived schema are not changes (especially for
  // account class, group membership, active state, and opening balances).
  for (const key of Object.keys(parsed) as Array<keyof typeof parsed>) {
    if (key !== "id" && !Object.prototype.hasOwnProperty.call(input ?? {}, key)) delete parsed[key];
  }
  return parsed;
}
