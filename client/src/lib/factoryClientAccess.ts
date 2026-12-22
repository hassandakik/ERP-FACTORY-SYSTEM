import type { FactoryMyAccess } from "@shared/apiTypes";
import { resolveFactoryPageKey } from "@shared/factoryAccessRegistry";
import { API } from "@/lib/api/endpoints";

export function canUseFactorySurface(
  access: FactoryMyAccess | undefined,
  pageKey: string,
  requiredVisibleTabs: readonly string[] = []
): boolean {
  if (!access) return false;
  if (access.fullAccess) return true;
  if (!access.hasFactoryAccess) return false;
  if (!access.pageKeys.includes(pageKey)) return false;

  const hidden = new Set(access.hiddenCostFields ?? []);
  return requiredVisibleTabs.every((key) => !hidden.has(key));
}

const SHARED_ACCOUNTING_READ_OWNERS = new Set([
  "factory/accounts",
  "factory/account-groups",
  "factory/vouchers",
  "factory/payroll-hub",
  "factory/import",
  "factory/settings",
  "factory/invoicing",
]);

const ACCOUNTS_ALL_READ_OWNERS = new Set([
  "factory/accounts",
  "factory/vouchers",
  "factory/payroll-hub",
  "factory/import",
  "factory/settings",
]);

function currentFactoryPageKey(path: string): string | null {
  return resolveFactoryPageKey(path);
}

export function factoryPageOwnsSharedAccountingRead(path: string): boolean {
  const pageKey = currentFactoryPageKey(path);
  return pageKey !== null && SHARED_ACCOUNTING_READ_OWNERS.has(pageKey);
}

export function factoryPageOwnsAccountsAllRead(path: string): boolean {
  const pageKey = currentFactoryPageKey(path);
  return pageKey !== null && ACCOUNTS_ALL_READ_OWNERS.has(pageKey);
}

/** Mirror the server's narrow Raw Materials exception, not general accounting access. */
export function factoryPageOwnsRawMaterialsPicker(path: string, input: RequestInfo | URL): boolean {
  if (currentFactoryPageKey(path) !== "factory/raw-materials") return false;
  const rawUrl = input instanceof Request ? input.url : String(input);
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== API.ledgerAccounts.list.path) return false;
    const params = url.searchParams;
    return (
      params.getAll("profile").length === 1 &&
      params.get("profile") === "picker" &&
      !params.getAll("includeHidden").includes("true") &&
      !params.has("companyId")
    );
  } catch {
    return false;
  }
}
