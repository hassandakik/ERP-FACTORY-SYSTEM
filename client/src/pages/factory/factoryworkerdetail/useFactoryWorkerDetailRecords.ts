// Extracted from ./useFactoryWorkerDetailState.ts
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBale, FactoryWorkerAdvance, FactoryWorkerDocument } from "@shared/schema";
import type { CashAccount } from "./types";
import type { useFactoryWorkerDetailContext } from "./useFactoryWorkerDetailContext";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/request";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function useFactoryWorkerDetailRecords(
  { selectedCompany, workerId }: Pick<ReturnType<typeof useFactoryWorkerDetailContext>, "selectedCompany" | "workerId">,
  startDate: string,
  endDate: string,
  baleQueryString: string
) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { data: bales, isLoading: balesLoading } = useQuery<FactoryBale[]>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId, "bales", startDate, endDate),
    // The detail screen needs only the summary columns of each bale.
    queryFn: () =>
      apiGet<FactoryBale[]>(`/api/factory/workers/${workerId}/bales`, {
        query: { ...Object.fromEntries(new URLSearchParams(baleQueryString)), profile: "worker-bales-summary" },
      }),
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: documents, isLoading: docsLoading } = useQuery<FactoryWorkerDocument[]>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId, "documents"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/documents`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchDocuments"));
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: workerAdvances, isLoading: advancesLoading } = useQuery<FactoryWorkerAdvance[]>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId, "advances"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/advances`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchAdvances"));
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey("/api/factory/cash-accounts", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return { bales, balesLoading, documents, docsLoading, workerAdvances, advancesLoading, cashAccounts };
}
