import { db } from "../../../db";
import {
  accountGroupReadSchema,
  accountGroupListSchema,
  createAccountGroupSchema,
  updateAccountGroupSchema,
  archiveAccountGroupSchema,
} from "@shared/reportBuilder/accountGroups";
import { accountSelectionSchema, sortAccountIdentities } from "@shared/reportBuilder/dataSources";
import { templateDefinitionSchema, type TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import { accountPickerContext, requireGroup, requireAccounts, type AccountPickerGrant } from "../shared/accountPickerAccess";
import { AccountGroupRepository, type AccountGroupRow } from "./accountGroupRepository";
import { verifyPickerMembers } from "../shared/accountPickerCatalog";
import { parseCommand, TemplateError } from "../templateAccess";

function expected(row: AccountGroupRow, revision: string): void {
  if (row.updatedAt.getTime() !== Date.parse(revision))
    throw new TemplateError("CONFLICT", "Account group changed; refresh before editing");
}

export async function createReportAccountGroup(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(createAccountGroupSchema, input);
  const context = accountPickerContext(grant);
  await requireGroup(context, "create");
  const members = sortAccountIdentities(command.members);
  await requireAccounts(context, members);
  return db.transaction(async (tx) => {
    await verifyPickerMembers(tx, members);
    const repo = new AccountGroupRepository(tx, context);
    const group = await repo.create(command.name);
    await repo.replace(group, members, 0);
    await repo.audit(group, "created", members);
    return { group, members };
  });
}

export async function updateReportAccountGroup(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(updateAccountGroupSchema, input);
  const context = accountPickerContext(grant);
  await requireGroup(context, "edit", command.groupId);
  const members = sortAccountIdentities(command.members);
  await requireAccounts(context, members);
  return db.transaction(async (tx) => {
    const repo = new AccountGroupRepository(tx, context);
    const group = await repo.get(command.groupId, true);
    expected(group, command.expectedUpdatedAt);
    if (group.archived) throw new TemplateError("ARCHIVED", "Restore account group before editing");
    const previous = await repo.members(group);
    await requireAccounts(context, previous);
    await verifyPickerMembers(tx, members);
    await repo.replace(group, members, previous.length);
    const updated = await repo.update(group, { name: command.name });
    await repo.audit(updated, "updated", members);
    return { group: updated, members };
  });
}

export async function archiveReportAccountGroup(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(archiveAccountGroupSchema, input);
  const context = accountPickerContext(grant);
  await requireGroup(context, "archive", command.groupId);
  return db.transaction(async (tx) => {
    const repo = new AccountGroupRepository(tx, context);
    const group = await repo.get(command.groupId, true);
    expected(group, command.expectedUpdatedAt);
    const members = await repo.members(group);
    await requireAccounts(context, members);
    if (group.archived === command.archived) return group;
    const updated = await repo.update(group, { archived: command.archived });
    await repo.audit(updated, command.archived ? "archived" : "unarchived", members);
    return updated;
  });
}

export async function listReportAccountGroups(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(accountGroupListSchema, input);
  const context = accountPickerContext(grant);
  await requireGroup(context, "list");
  return db.transaction(
    async (tx) => {
      const repo = new AccountGroupRepository(tx, context);
      const rows = await repo.list(command.archived, command.limit + 1, command.after);
      const page = rows.slice(0, command.limit);
      const items: AccountGroupRow[] = [];
      for (const row of page)
        if ((await grant.canManageGroup("read", context.ownerCompanyId, row.id)) === true) items.push(row);
      return { items, next: rows.length > command.limit ? page[page.length - 1].id : null };
    },
    { accessMode: "read only" }
  );
}

export async function readReportAccountGroup(input: unknown, grant: AccountPickerGrant) {
  const command = parseCommand(accountGroupReadSchema, input);
  const context = accountPickerContext(grant);
  await requireGroup(context, "read", command.groupId);
  return db.transaction(
    async (tx) => {
      const repo = new AccountGroupRepository(tx, context);
      const group = await repo.get(command.groupId);
      const members = await repo.members(group);
      await requireAccounts(context, members);
      return { group, members };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}

/** Copy a preset into a saved binding; publication never follows mutable group IDs.
 * The normal template service reauthorizes the resulting binding before saving.
 */
export async function buildAccountGroupBinding(
  input: unknown,
  binding: Pick<TemplateBinding, "key" | "period">,
  grant: AccountPickerGrant
): Promise<TemplateBinding> {
  const { group, members } = await readReportAccountGroup(input, grant);
  if (group.archived) throw new TemplateError("ARCHIVED", "Archived account group cannot be selected");
  const selection = accountSelectionSchema.parse(members);
  const parsed = templateDefinitionSchema.safeParse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    worksheets: [],
    bindings: [
      {
        ...binding,
        source: "account-balances",
        companyIds: [...new Set(selection.map((a) => a.companyId))],
        accountSelections: selection,
        maxRows: selection.length,
      },
    ],
  });
  if (!parsed.success) throw new TemplateError("INVALID_REQUEST", "Invalid account group binding");
  return parsed.data.bindings[0];
}
