import type { GoldenCoastAccountDefinition } from "./getGoldenCoastAccountDefinition";
// Extracted from ./goldenCoastAccounts.ts
import {
  GOLDEN_COAST_PHASE2_ACCOUNT_DEFS,
  GoldenCoastPhase2SetupError,
  type GoldenCoastLedgerRow,
  type GoldenCoastProvisioningPlan,
  type GoldenCoastRolePlanItem,
} from "./getGoldenCoastAccountDefinition";

function assertCompanyId(companyId: number): number {
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new GoldenCoastPhase2SetupError("companyId must be a positive integer");
  }
  return companyId;
}

/**
 * Company isolation guard. Phase 2 setup must never look at, adopt or repair an
 * account belonging to another company, so a foreign row is a hard error rather
 * than a silently skipped one.
 */
function assertCompanyScoped(companyId: number, accounts: readonly GoldenCoastLedgerRow[]): void {
  const foreign = accounts.find((account) => Number(account.companyId) !== companyId);
  if (foreign) {
    throw new GoldenCoastPhase2SetupError(
      `Ledger account ${foreign.id} belongs to company ${foreign.companyId}, not company ${companyId}`
    );
  }
}

function isLive(account: GoldenCoastLedgerRow): boolean {
  return account.active === true && account.deletedAt == null;
}

/** Lowest id wins so the oldest (most posted-against) account stays canonical. */
function byIdAscending(a: GoldenCoastLedgerRow, b: GoldenCoastLedgerRow): number {
  return a.id - b.id;
}

function pickForSubType(accounts: readonly GoldenCoastLedgerRow[], subType: string): GoldenCoastLedgerRow[] {
  return accounts.filter((account) => account.subType === subType).sort(byIdAscending);
}

export function computeGoldenCoastProvisioningPlan(input: {
  companyId: number;
  accounts: readonly GoldenCoastLedgerRow[];
  /**
   * Every live account name already used in this company, as name -> account id.
   * `uq_ledger_accounts_company_name_active` makes (company_id, name) unique
   * among non-deleted rows, so a rename or an insert that collides would abort
   * the whole provisioning transaction. Supplying this lets the planner avoid
   * the collision instead. Omitting it keeps the previous behaviour.
   */
  existingNames?: ReadonlyMap<string, number> | null;
}): GoldenCoastProvisioningPlan {
  const companyId = assertCompanyId(input.companyId);
  const accounts = input.accounts ?? [];
  assertCompanyScoped(companyId, accounts);
  const existingNames = input.existingNames ?? null;

  // Names this plan will consume, so two roles cannot claim the same name in
  // one run either.
  const claimedNames = new Set<string>();
  const nameIsFree = (name: string, ownerId: number | null): boolean => {
    if (claimedNames.has(name)) return false;
    if (!existingNames) return true;
    const holder = existingNames.get(name);
    return holder === undefined || (ownerId !== null && holder === ownerId);
  };

  const claimedAccountIds = new Set<number>();
  const items: GoldenCoastRolePlanItem[] = [];
  const warnings: string[] = [];

  for (const definition of GOLDEN_COAST_PHASE2_ACCOUNT_DEFS) {
    const item = planProvisioningRole(definition);

    const canonical = pickForSubType(accounts, definition.subType).filter(
      (account) => !claimedAccountIds.has(account.id)
    );
    let match = canonical.find(isLive) ?? canonical[0] ?? null;
    let adopted = false;
    if (!match) {
      const processDefinitionlegacySubTypes = () => {
        for (const legacySubType of definition.legacySubTypes) {
          const legacy = pickForSubType(accounts, legacySubType).filter((account) => !claimedAccountIds.has(account.id));
          const candidate = legacy.find(isLive) ?? legacy[0] ?? null;
          if (candidate) {
            match = candidate;
            adopted = true;
            break;
          }
        }
      };
      processDefinitionlegacySubTypes();
    }
    const updateClaimedAccountIds = () => {
      if (match) {
      const resolved = match;
      claimedAccountIds.add(resolved.id);
      claimedNames.add(resolved.name);
      item.accountId = resolved.id;
      item.code = resolved.code;

      // Any other live account on the same canonical sub type is reported but
      // never mutated or removed — Phase 2 does not destroy ledger history.
      const duplicates = canonical.filter((account) => account.id !== resolved.id && isLive(account));
      if (duplicates.length > 0) {
        item.duplicateAccountIds = duplicates.map((account) => account.id);
        item.warnings.push(
          `${duplicates.length} additional account(s) share subType "${definition.subType}" and were left untouched: ${duplicates
            .map((account) => `#${account.id} ${account.name}`)
            .join(", ")}`
        );
      }

      if (adopted) {
        item.repairs.push({
          field: "subType",
          from: resolved.subType,
          to: definition.subType,
          reason: `Adopt legacy account as the ${definition.role} role instead of creating a duplicate`,
        });
      }

      checkAccountType(definition, resolved, item, nameIsFree, claimedNames);

      item.action = adopted ? "adopt" : item.repairs.length > 0 ? "repair" : "none";
    }
    };
    updateClaimedAccountIds();

    if (item.accountId === null) {
      // Nothing existing to adopt: make sure the name we plan to insert cannot
      // trip the (company_id, name) unique index.
      if (!nameIsFree(item.name, null)) {
        const disambiguated = `${item.name} (${definition.code})`;
        item.warnings.push(
          `Another active account is already named "${item.name}"; creating the ${definition.role} account as "${disambiguated}"`
        );
        item.name = disambiguated;
      }
      claimedNames.add(item.name);
    }

    warnings.push(...item.warnings);
    items.push(item);
  }

  const createRoles = items.filter((item) => item.action === "create").map((item) => item.role);
  const adoptRoles = items.filter((item) => item.action === "adopt").map((item) => item.role);
  const repairRoles = items.filter((item) => item.action === "repair").map((item) => item.role);

  return {
    companyId,
    items,
    createRoles,
    adoptRoles,
    repairRoles,
    warnings,
    isClean: createRoles.length === 0 && adoptRoles.length === 0 && repairRoles.length === 0,
  };
}

function checkAccountType(
  definition: GoldenCoastAccountDefinition,
  resolved: GoldenCoastLedgerRow,
  item: GoldenCoastRolePlanItem,
  nameIsFree: (name: string, ownerId: number | null) => boolean,
  claimedNames: Set<string>
) {
  if (!definition.acceptedAccountTypes.includes(resolved.accountType)) {
    item.repairs.push({
      field: "accountType",
      from: resolved.accountType,
      to: definition.accountType,
      reason: `Role ${definition.role} requires account type ${definition.accountType}`,
    });
  }

  if (resolved.name !== definition.name) {
    if (definition.legacyNames.includes(resolved.name) && nameIsFree(definition.name, resolved.id)) {
      claimedNames.add(definition.name);
      item.repairs.push({
        field: "name",
        from: resolved.name,
        to: definition.name,
        reason: "Rename legacy Supplier Partner account to its Golden Coast role name",
      });
    } else if (definition.legacyNames.includes(resolved.name)) {
      // Renaming would collide with another live account in this company.
      item.name = resolved.name;
      item.warnings.push(
        `Account #${resolved.id} kept the name "${resolved.name}": another active account is already named "${definition.name}"`
      );
    } else {
      item.name = resolved.name;
      item.warnings.push(
        `Account #${resolved.id} uses the custom name "${resolved.name}"; Phase 2 kept it instead of renaming to "${definition.name}"`
      );
    }
  }

  if (definition.requiresVisible && resolved.isHidden) {
    item.repairs.push({
      field: "isHidden",
      from: true,
      to: false,
      reason: "Golden Coast requires this account to be readable on the balance sheet",
    });
  }

  if (!resolved.active) {
    item.repairs.push({
      field: "active",
      from: false,
      to: true,
      reason: "Required Golden Coast role was inactive",
    });
  }
  if (resolved.deletedAt != null) {
    item.repairs.push({
      field: "deletedAt",
      from: String(resolved.deletedAt),
      to: null,
      reason: "Required Golden Coast role was soft deleted",
    });
  }
}

function planProvisioningRole(definition: GoldenCoastAccountDefinition) {
  const item: GoldenCoastRolePlanItem = {
    role: definition.role,
    subType: definition.subType,
    code: definition.code,
    name: definition.name,
    accountType: definition.accountType,
    requiresVisible: definition.requiresVisible,
    openingBalanceTargetUsd: definition.openingBalanceTargetUsd ?? null,
    ownershipSharePct: definition.ownershipSharePct ?? null,
    settingsKey: definition.settingsKey ?? null,
    action: "create",
    accountId: null,
    repairs: [],
    warnings: [],
    duplicateAccountIds: [],
  };
  return item;
}
