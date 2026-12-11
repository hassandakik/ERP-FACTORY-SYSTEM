import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { companies } from "@shared/schema";
import { accountSearchSchema, type AccountPickerCompany } from "@shared/reportBuilder/accountGroups";
import { parseCommand } from "./templateAccess";
import { accountPickerContext, requireBrowse, type AccountPickerGrant } from "./shared/accountPickerAccess";
import { readPickerAccounts } from "./shared/accountPickerCatalog";

/** Company choices are restricted to trusted tenant scope and permission grant.
 * No app-mode whitelist: source-specific grants determine actual availability.
 */
export async function listAccountPickerCompanies(grant: AccountPickerGrant): Promise<AccountPickerCompany[]> {
  const context = accountPickerContext(grant);
  const allowed: number[] = [];
  for (const companyId of context.allowed) {
    if (typeof grant.canBrowseCompany === "function" && (await grant.canBrowseCompany(companyId)) === true)
      allowed.push(companyId);
  }
  if (!allowed.length) return [];
  return db.transaction(
    async (tx) =>
      tx
        .select({
          companyId: companies.id,
          name: companies.name,
          appMode: companies.companyType,
        })
        .from(companies)
        .where(and(inArray(companies.id, allowed), eq(companies.active, true)))
        .orderBy(companies.id),
    { accessMode: "read only" }
  );
}

export async function searchReportAccounts(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(accountSearchSchema, input);
  const context = accountPickerContext(grant);
  await requireBrowse(context, command.companyId, command.accountKind);
  return db.transaction(
    async (tx) => {
      const candidates = await readPickerAccounts(tx, command.companyId, command.accountKind, {
        query: command.query,
        after: command.after,
        limit: command.limit + 1,
        includeInactive: command.includeInactive,
      });
      const page = candidates.slice(0, command.limit);
      const items = [];
      for (const candidate of page) {
        if (
          typeof grant.canReadAccount === "function" &&
          (await grant.canReadAccount({
            companyId: candidate.companyId,
            accountKind: candidate.accountKind,
            accountId: candidate.accountId,
          })) === true
        )
          items.push(candidate);
      }
      // Permission-filtered pages may be short/empty. Cursor advances over
      // scanned records; it is not a total count or a permission bypass.
      return { items, next: candidates.length > command.limit ? page[page.length - 1].accountId : null };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
