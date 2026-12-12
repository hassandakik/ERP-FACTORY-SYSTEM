/**
 * A new ledger account and its audit row on the caller's transaction: the one
 * way the live route (POST /api/ledger-accounts) and the replay of an account
 * created offline on a PC and approved (server/edge/ledgerAccountApply.ts)
 * create an account. Refusals keep the live route's statuses and bodies.
 */
import { and, eq, isNull } from "drizzle-orm";
import {
  insertLedgerAccountSchema,
  ledgerAccounts,
  type InsertLedgerAccount,
  type LedgerAccount,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { logAudit } from "../helpers/_helpers";
import { isSystemResolvedAccountCode } from "../../services/accounting/system-accounts/systemAccounts";
import {
  SYSTEM_ACCOUNT_CODE_RESERVED_CODE,
  SYSTEM_ACCOUNT_CODE_RESERVED_MESSAGE,
  VALID_LEDGER_SUBTYPES,
} from "./ledgerParentErrorResponse";

export class LedgerAccountCreateRefusal extends Error {
  constructor(
    readonly status: number,
    readonly body: { message: string; code?: string }
  ) {
    super(body.message);
    this.name = "LedgerAccountCreateRefusal";
  }
}

export interface LedgerAccountActor {
  userId: string;
  username: string;
}

async function taken(tx: DbTransaction, companyId: number, column: "code" | "name", value: string) {
  const found = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(column === "code" ? ledgerAccounts.code : ledgerAccounts.name, value),
        eq(ledgerAccounts.companyId, companyId),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(1);
  return found.length > 0;
}

/** A free code from the first three letters of each word of the name. */
async function generatedCode(tx: DbTransaction, companyId: number, name: string): Promise<string> {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  const baseCode =
    words
      .map((w) => w.substring(0, 3))
      .join("")
      .toUpperCase() || "ACC";
  let code = baseCode;
  let suffix = 1;
  while (isSystemResolvedAccountCode(code) || (await taken(tx, companyId, "code", code))) {
    code = `${baseCode}${suffix}`;
    suffix++;
  }
  return code;
}

/**
 * `takenCode: "generate"` (the replay: the PC chose its code without seeing the
 * cloud's) derives a free code from the name when the asked one is used,
 * instead of refusing.
 */
export async function createLedgerAccountTx(
  tx: DbTransaction,
  parsed: InsertLedgerAccount,
  actor: LedgerAccountActor,
  { takenCode = "refuse" }: { takenCode?: "refuse" | "generate" } = {}
): Promise<LedgerAccount> {
  if (await taken(tx, parsed.companyId, "name", parsed.name)) {
    throw new LedgerAccountCreateRefusal(400, {
      message: "Duplicate ledger: A ledger account with this name already exists",
    });
  }
  // Phase 19 (B), C6: a code the system resolves accounts by is the
  // registry's to create (ensureSystemAccounts), never a user's.
  if (parsed.code && isSystemResolvedAccountCode(parsed.code)) {
    throw new LedgerAccountCreateRefusal(409, {
      message: SYSTEM_ACCOUNT_CODE_RESERVED_MESSAGE,
      code: SYSTEM_ACCOUNT_CODE_RESERVED_CODE,
    });
  }
  let code = parsed.code;
  if (code && (await taken(tx, parsed.companyId, "code", code))) {
    if (takenCode === "refuse") {
      throw new LedgerAccountCreateRefusal(400, { message: "Ledger account code already exists" });
    }
    code = undefined;
  }
  if (!code) code = await generatedCode(tx, parsed.companyId, parsed.name);

  // Opening balance amount and side must both be present or both absent.
  const hasBalance = parsed.openingBalance && !toMoney(parsed.openingBalance).isZero();
  const hasSide = parsed.openingBalanceSide && (parsed.openingBalanceSide as string) !== "";
  if (hasBalance && !hasSide) {
    throw new LedgerAccountCreateRefusal(400, { message: "Opening balance requires Dr/Cr side" });
  }
  // "Group" marks a parent group and bypasses the per-type validation intentionally.
  if (parsed.subType && parsed.subType !== "Group" && VALID_LEDGER_SUBTYPES[parsed.accountType]) {
    if (!VALID_LEDGER_SUBTYPES[parsed.accountType].includes(parsed.subType)) {
      throw new LedgerAccountCreateRefusal(400, {
        message: `Invalid subType "${parsed.subType}" for accountType "${parsed.accountType}". Valid options: ${VALID_LEDGER_SUBTYPES[parsed.accountType].join(", ")}`,
      });
    }
  }

  // Wave 16 (B): created and audited in one transaction.
  const [created] = await tx
    .insert(ledgerAccounts)
    .values({ ...parsed, code })
    .returning();
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId: parsed.companyId,
      action: "create",
      tableName: "ledger_accounts",
      recordId: created.id,
      recordIdentifier: created.name,
      changes: {
        name: { new: created.name },
        code: { new: created.code },
        accountType: { new: created.accountType },
        subType: { new: created.subType || null },
        openingBalance: { new: created.openingBalance || "0" },
        openingBalanceSide: { new: created.openingBalanceSide || null },
      },
    },
    tx
  );
  return created;
}

export const parseLedgerAccountInput = (input: unknown) => insertLedgerAccountSchema.parse(input);
