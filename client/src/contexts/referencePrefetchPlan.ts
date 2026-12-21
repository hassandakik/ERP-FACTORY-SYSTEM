import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { QueryClient } from "@tanstack/react-query";
import type { CompanyType } from "@/contracts/sessionContracts";
import { API } from "@/lib/api/endpoints";
import { REFERENCE_LIST_PATHS } from "@/lib/api/referenceListPaths";
import { companyDataKey } from "@/lib/frontendDataArchitecture";
import { runWhenIdle } from "@/lib/mobilePerformance";
import { stableReferenceQueryPolicy } from "@/lib/queryPolicies";

/**
 * Background reference-data prefetch after a company is selected.
 *
 * It used to fetch the same eight ERP lists for every company type, at once,
 * while the first page was still loading: Factory, Properties and Supplier
 * Partner workspaces read their own endpoints, and the employees list computes a
 * ledger balance per employee on every call. Now the list depends on the
 * company type, waits until the foreground page's requests have settled, runs
 * two at a time and stops when the company changes. Pages still fetch anything
 * they need on mount, so a skipped prefetch only means that page loads it itself.
 */
const ERP_REFERENCE_LISTS = [
  API.suppliers.list.path,
  API.customers.list.path,
  API.locations.list.path,
  REFERENCE_LIST_PATHS.fixedAssets,
  API.stockGroups.list.path,
  REFERENCE_LIST_PATHS.stockCategories,
  REFERENCE_LIST_PATHS.stockGrades,
] as const;

export const REFERENCE_PREFETCH_BY_COMPANY_TYPE: Readonly<Record<CompanyType, readonly string[]>> = {
  erp: ERP_REFERENCE_LISTS,
  retail: ERP_REFERENCE_LISTS,
  // Factory screens read /api/factory/* masters; locations are the shared list they use.
  factory: [API.locations.list.path],
  factory_v2: [API.locations.list.path],
  supplier_partner: [API.locations.list.path],
  properties: [],
};

/** The lists worth prefetching for this company type and role (empty for POS terminals). */
export function referencePrefetchUrls(companyType: CompanyType | undefined, role: string | undefined): string[] {
  // POS terminals are refused these lists by the server (requireNonPOS) and never show them.
  if (hasRolePermission(role, "pos.terminal")) return [];
  return [...(REFERENCE_PREFETCH_BY_COMPANY_TYPE[companyType ?? "erp"] ?? ERP_REFERENCE_LISTS)];
}

const PREFETCH_CONCURRENCY = 2;
const FOREGROUND_SETTLE_POLL_MS = 250;
const FOREGROUND_SETTLE_MAX_WAIT_MS = 8_000;

let generation = 0;
let cancelPending: (() => void) | null = null;

/** Cancels a scheduled prefetch (company changed, logout). */
export function cancelReferencePrefetch(): void {
  generation += 1;
  cancelPending?.();
  cancelPending = null;
}

function waitForForegroundToSettle(queryClient: QueryClient, isCurrent: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelIdle: (() => void) | null = null;
    const check = () => {
      timer = null;
      if (!isCurrent()) return resolve();
      if (queryClient.isFetching() > 0 && Date.now() - startedAt < FOREGROUND_SETTLE_MAX_WAIT_MS) {
        timer = setTimeout(check, FOREGROUND_SETTLE_POLL_MS);
        return;
      }
      cancelIdle = runWhenIdle(() => {
        cancelIdle = null;
        resolve();
      });
    };
    cancelPending = () => {
      if (timer) clearTimeout(timer);
      cancelIdle?.();
      resolve();
    };
    timer = setTimeout(check, FOREGROUND_SETTLE_POLL_MS);
  });
}

export function scheduleReferencePrefetch(
  queryClient: QueryClient,
  companyId: number,
  companyType: CompanyType | undefined,
  role: string | undefined
): Promise<void> {
  cancelReferencePrefetch();
  const urls = referencePrefetchUrls(companyType, role);
  if (urls.length === 0) return Promise.resolve();
  const scheduled = generation;
  const isCurrent = () => generation === scheduled;
  return waitForForegroundToSettle(queryClient, isCurrent).then(async () => {
    if (!isCurrent()) return;
    cancelPending = null;
    const queue = [...urls];
    const lane = async () => {
      for (let url = queue.shift(); url && isCurrent(); url = queue.shift()) {
        await queryClient.prefetchQuery({ queryKey: companyDataKey(url, companyId), ...stableReferenceQueryPolicy });
      }
    };
    await Promise.all(Array.from({ length: PREFETCH_CONCURRENCY }, lane));
  });
}
