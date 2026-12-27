import { useQuery } from "@tanstack/react-query";
import type { Account } from "@/components/AccountSidebar";
import { apiGet } from "@/lib/api/request";

const PATH = "/api/accounts/voucher-sidebar";

/** Every account a voucher line can use, with its posted USD balance (debit positive). */
export function useVoucherSidebarAccounts(companyId: number | undefined, enabled = true) {
  return useQuery<Account[]>({
    queryKey: [PATH, companyId],
    // "no-store" also skips the browser-side read cache (bandwidthHotspotGuard), which would
    // answer a refetch with balances up to 30 seconds old.
    queryFn: ({ signal }) => apiGet<Account[]>(PATH, { signal, cache: "no-store" }),
    enabled: enabled && !!companyId,
    // Opening a new or saved voucher, or coming back to it, reads the balances again. No staleTime
    // of 0: the realtime audit (scripts/audit-realtime.mjs) keeps that out of this surface.
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
}
