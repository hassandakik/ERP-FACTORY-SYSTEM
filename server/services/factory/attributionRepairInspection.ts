import { and, eq, sql } from "drizzle-orm";
import { factoryBalePhotos, factoryDaybookEntries, userCompanyRoles, users } from "@shared/schema";
import { db } from "../../db";
import { z } from "zod";
import type { RequestSchemas } from "../../lib/validateRequest";

export const APPLY_CONFIRMATION = "REPAIR_TRUNCATED_USER_ATTRIBUTION";

type CompanyUser = { id: string; username: string };
export type RepairCandidate = {
  table: "factory_daybook_entries" | "factory_bale_photos";
  rowId: number;
  column: "created_by" | "uploaded_by";
  storedValue: string;
  userId: string;
  username: string;
};
type Unresolved = {
  table: "factory_daybook_entries" | "factory_bale_photos";
  rowId: number;
  column: "created_by" | "uploaded_by";
  storedValue: string;
  reason: "NO_COMPANY_USER_MATCH" | "AMBIGUOUS_COMPANY_USER_MATCH";
  matchingUserIds: string[];
};

function isTruncatedNumericUserId(value: string | null): value is string {
  return typeof value === "string" && /^[0-9]+$/.test(value);
}

function resolvePrefix(
  usersInCompany: readonly CompanyUser[],
  table: RepairCandidate["table"],
  rowId: number,
  column: RepairCandidate["column"],
  storedValue: string
): RepairCandidate | Unresolved {
  const matches = usersInCompany.filter((user) => user.id.startsWith(storedValue));
  if (matches.length === 1) {
    return {
      table,
      rowId,
      column,
      storedValue,
      userId: matches[0].id,
      username: matches[0].username,
    };
  }
  return {
    table,
    rowId,
    column,
    storedValue,
    reason: matches.length === 0 ? "NO_COMPANY_USER_MATCH" : "AMBIGUOUS_COMPANY_USER_MATCH",
    matchingUserIds: matches.map((user) => user.id),
  };
}

export async function inspectCompanyAttribution(companyId: number): Promise<{
  candidates: RepairCandidate[];
  unresolved: Unresolved[];
}> {
  const roleRows = await db
    .select({ id: users.id, username: users.username })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(eq(userCompanyRoles.companyId, companyId));
  const usersInCompany = [...new Map(roleRows.map((row) => [row.id, { id: row.id, username: row.username }])).values()];

  const daybookRows = await db
    .select({ id: factoryDaybookEntries.id, value: factoryDaybookEntries.createdBy })
    .from(factoryDaybookEntries)
    .where(and(eq(factoryDaybookEntries.companyId, companyId), sql`${factoryDaybookEntries.createdBy} ~ '^[0-9]+$'`));
  const photoRows = await db
    .select({ id: factoryBalePhotos.id, value: factoryBalePhotos.uploadedBy })
    .from(factoryBalePhotos)
    .where(and(eq(factoryBalePhotos.companyId, companyId), sql`${factoryBalePhotos.uploadedBy} ~ '^[0-9]+$'`));

  const candidates: RepairCandidate[] = [];
  const unresolved: Unresolved[] = [];
  for (const row of daybookRows) {
    if (!isTruncatedNumericUserId(row.value)) continue;
    const result = resolvePrefix(usersInCompany, "factory_daybook_entries", row.id, "created_by", row.value);
    if ("userId" in result) candidates.push(result);
    else unresolved.push(result);
  }
  for (const row of photoRows) {
    if (!isTruncatedNumericUserId(row.value)) continue;
    const result = resolvePrefix(usersInCompany, "factory_bale_photos", row.id, "uploaded_by", row.value);
    if ("userId" in result) candidates.push(result);
    else unresolved.push(result);
  }

  return { candidates, unresolved };
}

// resolveRequestCompanyId reads an optional companyId from the body or query
// and refuses one that is not the session company.
export const repairAttributionInput = {
  query: z.strictObject({ companyId: z.string().optional() }),
  body: z.union([
    z.undefined(),
    z.strictObject({
      dryRun: z.boolean().optional(),
      confirmation: z.string().optional(),
      companyId: z.union([z.number(), z.string()]).nullable().optional(),
    }),
  ]),
} satisfies RequestSchemas;
