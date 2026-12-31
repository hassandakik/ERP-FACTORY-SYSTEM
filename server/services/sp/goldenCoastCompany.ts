import { and, eq, inArray, isNull } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { companyHasRule } from "../company-rules/companyRuleRegistry";

const CAPITAL_ROLES = ["gc_partner_capital", "gc_owner_capital"];

/** Whether both Golden Coast capital accounts exist, whatever the module switch says. */
export async function hasGoldenCoastAccounts(conn: DatabaseOrTransaction, companyId: number): Promise<boolean> {
  const rows = await conn
    .select({ subType: ledgerAccounts.subType })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        inArray(ledgerAccounts.subType, CAPITAL_ROLES),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const found = new Set(rows.map((row) => row.subType));
  return CAPITAL_ROLES.every((role) => found.has(role));
}

/**
 * A Golden Coast company has the module switched on and its two capital
 * accounts set up. It is never recognised by its name.
 */
export async function isGoldenCoastCompany(conn: DatabaseOrTransaction, companyId: number): Promise<boolean> {
  return companyHasRule(companyId, "golden_coast") && (await hasGoldenCoastAccounts(conn, companyId));
}
