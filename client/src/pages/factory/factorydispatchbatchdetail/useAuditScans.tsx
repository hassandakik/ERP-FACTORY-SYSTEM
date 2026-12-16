import { getDispatchAuditScans } from "@/lib/api/getDispatchAuditScans";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { AuditScan } from "./types";

export function useAuditScans(
  batchId: number | null,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  me: { role: string } | undefined,
  showBales: boolean,
  isDeveloper: boolean
) {
  return useQuery<AuditScan[]>({
    queryKey: companyQueryKey(`/api/factory/dispatch-batches/${batchId}/audit`, selectedCompany?.id, me?.role ?? null),
    placeholderData: () => undefined,
    queryFn: async () => {
      return getDispatchAuditScans(batchId);
    },
    enabled: Boolean(selectedCompany?.id) && !!batchId && showBales && isDeveloper,
  });
}
