import { retryVoucherRead } from "./retryVoucherRead";
import { useQuery } from "@tanstack/react-query";
import type { Account } from "@/components/AccountSidebar";
import { erpEndpoints } from "@/lib/api/erpEndpoints";

/** Every account a voucher line can use, with its posted USD balance (debit positive). */
export function useVoucherSidebarAccounts(companyId: number | undefined, enabled = true) {
  return useQuery<Account[]>({
    queryKey: [erpEndpoints.voucherSidebar, companyId],
    retry: retryVoucherRead,
    enabled: enabled && !!companyId,
    // Opening a new or saved voucher, or coming back to it, reads the balances again. No staleTime
    // of 0: the realtime audit (scripts/audit-realtime.mjs) keeps that out of this surface.
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
}
