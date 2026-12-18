import { COMPANY_ROLE_NAMES, hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "../featureFlags";
import { isOfflinePosCashInput, OFFLINE_POS_SALE_KIND } from "@shared/offlinePosCashPolicy";
import { getAppDate } from "../queryClientGetAppDate";
import {
  captureCompanyMutationSnapshot,
  assertCompanyMutationSnapshot,
  captureCompanyReadSnapshot,
} from "../companyCacheScope";
import { isCreateOnlyClientWriteBlocked } from "../createOnlyRequestGuard";
import type { BrowserActor } from "./browserOutbox";
import { offlineWritesBlocked } from "./coldStartState";
import { getVerifiedOfflineReadScope, isVerifiedOfflineReadVaultUnlocked } from "./offlineReadCache";
import { COLD_START_WINDOW_MS, getOfflineReadGrant, VAULT_CHECK_VALUE } from "./offlineReadCacheFindColdStartTicket";
import { isSameOfflineReadActor, isUnlockableVaultGrant } from "./offlineReadScopeChecks";
import { unlockedVault, verificationVersion, verifiedTransactionIdentity } from "./saveVerifiedOfflineReadBatch";
import { openOfflineVaultBody, vaultCheckScope } from "./secureSnapshotVault";
import { offlineError } from "./offlineError";
import { supportedOfflineKind } from "./offlineCoverage";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";

type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

// Read the actor only from live verification in this tab. The cached user and
// the selected company must agree, even if another tab just changed storage.
export function verifiedBrowserActor(signedInUser: unknown): BrowserActor | null {
  if (offlineWritesBlocked()) return null;
  const scope = getVerifiedOfflineReadScope();
  const company = captureCompanyReadSnapshot();
  const user = fields(signedInUser);
  if (
    !scope ||
    company.transitioning ||
    company.companyId !== scope.companyId ||
    String(user.id ?? "") !== scope.userId ||
    user.active === false ||
    !verifiedTransactionIdentity(scope)
  )
    return null;
  return scope;
}

// Keep capture aligned with the role checks in the existing replay handlers.
const restricted = (value: unknown) =>
  hasRolePermission(value, "restricted.view_only") ||
  hasRolePermission(value, "restricted.create_only") ||
  hasRolePermission(value, "restricted.erp_tester");
const ADMIN_ONLY_BROWSER_KINDS = [
  "voucher.journal.v1",
  "receiving.container-offload.v1",
  "factory.request.v1",
  "customer.create.v1",
  "supplier.create.v1",
  "properties.rent-receipt.v1",
];

export function requireBrowserKindAccess(actor: BrowserActor, kind: string, input: unknown): void {
  const identity = verifiedTransactionIdentity(actor);
  const user = fields(identity?.[OFFLINE_API.identity.me]);
  const companies = identity?.[OFFLINE_API.identity.userCompanies];
  const assignment = Array.isArray(companies)
    ? companies.map(fields).find((item) => Number(item.companyId) === actor.companyId)
    : undefined;
  const write = supportedOfflineKind(kind);
  const role = assignment?.role ?? user.currentRole ?? user.role;
  if (
    !write ||
    !assignment ||
    !activeBrowserIdentity(assignment, user, actor) ||
    !validBrowserRole(role, user) ||
    isCreateOnlyClientWriteBlocked(String(role), write.method, write.path) ||
    !matchesBrowserCompany(assignment, kind, fields(input), actor) ||
    user.posViewOnly === true ||
    assignment.posViewOnly === true
  ) {
    throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
  }
  // Browser journals deliberately start with roles that have full business
  // permissions. Never infer posting authority from a cached account list.
  if (requiresUnavailableAdminRole(kind, role, user)) {
    throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
  }
  if (hasRolePermission(role, "pos.terminal") || hasRolePermission(user.currentRole ?? user.role, "pos.terminal")) {
    requirePosKindAccess(assignment, user, kind, input);
  }
}

/** Remains valid only for this tab's original login, selected company and
 * unlocked generation. Run the returned synchronous check again in Dexie. */
export async function prepareBrowserWrite(actor: BrowserActor, kind: string, input: unknown): Promise<() => void> {
  const write = supportedOfflineKind(kind);
  if (!write) throw offlineError("OFFLINE_WRITE_NOT_SUPPORTED");
  // The qualified, independent POS cash pilot does not require the saved-page
  // vault. It still requires a fresh live identity, exact till and company,
  // and the same encrypted operation envelope and server-side rechecks.
  if (OFFLINE_POS_CASH_ENABLED && !OFFLINE_MODE_ENABLED) {
    const snapshot = captureCompanyMutationSnapshot(write.method, write.path);
    const version = verificationVersion;
    const authorize = () => {
      if (
        offlineWritesBlocked() ||
        version !== verificationVersion ||
        !snapshot ||
        snapshot.companyId !== actor.companyId ||
        !isSameOfflineReadActor(getVerifiedOfflineReadScope(), actor)
      ) {
        throw offlineError("OFFLINE_SCOPE_MISMATCH");
      }
      assertCompanyMutationSnapshot(snapshot);
      const identity = verifiedTransactionIdentity(actor);
      const user = fields(identity?.[OFFLINE_API.identity.me]);
      if (
        kind !== OFFLINE_POS_SALE_KIND ||
        !isOfflinePosCashInput(input, getAppDate()) ||
        !hasRolePermission(user.currentRole ?? user.role, "pos.terminal")
      ) {
        throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
      }
      requireBrowserKindAccess(actor, kind, input);
    };
    authorize();
    return authorize;
  }
  return prepareLocalStorageScope(actor, write.method, write.path, () => requireBrowserKindAccess(actor, kind, input));
}

/** Manual review drafts cannot post or reach the replay transport. Start with
 * verified ERP/Factory Admin/Developer accounts; the normal online route remains
 * responsible for the real operation's authorization. */
export async function prepareBrowserReviewDraftScope(
  actor: BrowserActor,
  kind: "container-offload" | "po-import" | "factory-stock-entry",
  target: string
): Promise<() => void> {
  if (kind !== "container-offload" && kind !== "po-import" && kind !== "factory-stock-entry")
    throw offlineError("OFFLINE_BROWSER_INPUT_INVALID");
  const factory = kind === "factory-stock-entry";
  const path =
    kind === "container-offload"
      ? OFFLINE_API.containerOffload(target)
      : factory
        ? OFFLINE_API.factory.stockEntry
        : OFFLINE_API.poImport;
  if (
    (kind === "container-offload" && !/^[1-9]\d{0,9}$/.test(target)) ||
    (kind === "po-import" && target !== "preview") ||
    (factory && target !== "cart")
  )
    throw offlineError("OFFLINE_BROWSER_INPUT_INVALID");
  const authorize = () => {
    const identity = verifiedTransactionIdentity(actor);
    const me = fields(identity?.[OFFLINE_API.identity.me]);
    const companies = identity?.[OFFLINE_API.identity.userCompanies];
    const assignment = Array.isArray(companies)
      ? companies.map(fields).find((item) => Number(item.companyId) === actor.companyId)
      : undefined;
    if (
      !assignment ||
      assignment.companyActive === false ||
      (factory
        ? !["factory", "factory_v2"].includes(String(assignment.companyType))
        : assignment.companyType !== "erp") ||
      me.active === false ||
      String(me.id ?? "") !== actor.userId ||
      !hasRolePermission(assignment.role ?? me.currentRole ?? me.role, "system.admin") ||
      !hasRolePermission(me.currentRole ?? me.role, "system.admin") ||
      me.posViewOnly === true ||
      assignment.posViewOnly === true
    ) {
      throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
    }
  };
  return prepareLocalStorageScope(actor, "POST", path, authorize);
}

async function prepareLocalStorageScope(
  actor: BrowserActor,
  method: string,
  path: string,
  authorize: () => void
): Promise<() => void> {
  const vault = unlockedVault;
  if (offlineWritesBlocked() || !vault || !isVerifiedOfflineReadVaultUnlocked(actor)) {
    throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  }
  const snapshot = captureCompanyMutationSnapshot(method, path);
  const version = verificationVersion;
  if (!snapshot || snapshot.companyId !== actor.companyId) throw offlineError("OFFLINE_SCOPE_MISMATCH");
  authorize();
  const grant = await getOfflineReadGrant(actor);
  if (
    !isUnlockableVaultGrant(grant) ||
    grant.vaultSalt !== vault.vault.salt ||
    !Number.isSafeInteger(grant.preparedAt) ||
    !Number.isSafeInteger(grant.expiresAt) ||
    grant.preparedAt > Date.now() ||
    grant.expiresAt - grant.preparedAt > COLD_START_WINDOW_MS ||
    grant.completed <= 0 ||
    grant.completed !== grant.total
  ) {
    throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  }
  const check = await openOfflineVaultBody(
    grant.vaultCheck,
    vault.vault,
    vaultCheckScope(actor, grant.preparedAt, grant.expiresAt)
  );
  if (check !== VAULT_CHECK_VALUE) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  const guard = () => {
    assertCompanyMutationSnapshot(snapshot);
    if (
      offlineWritesBlocked() ||
      version !== verificationVersion ||
      unlockedVault !== vault ||
      grant.expiresAt <= Date.now() ||
      grant.preparedAt > Date.now() ||
      !isSameOfflineReadActor(getVerifiedOfflineReadScope(), actor)
    ) {
      throw offlineError("OFFLINE_SCOPE_MISMATCH");
    }
    authorize();
  };
  guard();
  return guard;
}

function matchesBrowserCompany(assignment: Fields, kind: string, input: Fields, actor: BrowserActor) {
  if (kind === "factory.request.v1") {
    return (
      ["factory", "factory_v2"].includes(String(assignment.companyType)) && Number(input.companyId) === actor.companyId
    );
  }
  if (kind === "properties.rent-receipt.v1") {
    return assignment.companyType === "properties" && Number(input.companyId) === actor.companyId;
  }
  return assignment.companyType === "erp";
}

function requirePosKindAccess(assignment: Fields, user: Fields, kind: string, input: unknown): void {
  const location = assignment.assignedLocationId ?? user.assignedLocationId ?? user.currentLocationId;
  const sale = fields(input);
  if (canTransferFromAssignedLocation(kind, location, sale)) {
    return;
  }
  if (kind !== "pos.sale.v1" || !location || Number(location) !== Number(sale.locationId)) {
    throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
  }
  requirePosPaymentAccount(assignment, user, sale);
}

function validBrowserRole(role: unknown, user: Fields) {
  return !(
    !COMPANY_ROLE_NAMES.some((name) => name === role) ||
    restricted(role) ||
    restricted(user.currentRole ?? user.role)
  );
}

function requiresUnavailableAdminRole(kind: string, role: unknown, user: Fields) {
  return (
    ADMIN_ONLY_BROWSER_KINDS.includes(kind) &&
    (!hasRolePermission(role, "system.admin") || !hasRolePermission(user.currentRole ?? user.role, "system.admin"))
  );
}

function canTransferFromAssignedLocation(kind: string, location: unknown, sale: Fields) {
  return (
    kind === "stock.transfer.v1" &&
    location &&
    Array.isArray(sale.items) &&
    sale.items.length &&
    sale.items.every((line) => Number(fields(line).sourceLocationId ?? sale.sourceLocationId) === Number(location))
  );
}

function requirePosPaymentAccount(assignment: Fields, user: Fields, sale: Fields) {
  if (sale.paymentAccountType === "bank" || sale.paymentMethod === "bank") {
    throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
  }
  if (invalidPosCashAccount(assignment, user, sale)) throw offlineError("OFFLINE_BROWSER_ACCESS_DENIED");
}

function activeBrowserIdentity(assignment: Fields, user: Fields, actor: BrowserActor) {
  return !(assignment.companyActive === false || user.active === false || String(user.id ?? "") !== actor.userId);
}

function invalidPosCashAccount(assignment: Fields, user: Fields, sale: Fields) {
  const cash = assignment.cashAccountId ?? user.cashAccountId;
  return (
    !sale.isCreditSale &&
    (sale.paymentAccountType ?? sale.paymentMethod ?? "cash") === "cash" &&
    (!cash || Number(cash) !== Number(sale.paymentAccountId ?? sale.cashAccountId))
  );
}
