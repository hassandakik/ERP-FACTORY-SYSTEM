// Extracted from ./useFactoryWorkerDetailModelPart1.ts
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBale, FactoryWorkerAdvance, FactoryWorkerDocument } from "@shared/schema";
import type { CashAccount } from "./types";
import type { useFactoryWorkerDetailModelPart1Part1 } from "./useFactoryWorkerDetailModelPart1Part1";

export function useFactoryWorkerDetailModelPart1Part4(
  {
    selectedCompany,
    workerId,
  }: Pick<ReturnType<typeof useFactoryWorkerDetailModelPart1Part1>, "selectedCompany" | "workerId">,
  startDate: string,
  endDate: string,
  baleQueryString: string
) {
  const { data: bales, isLoading: balesLoading } = useQuery<FactoryBale[]>({
    queryKey: companyQueryKey("/api/factory/workers", selectedCompany?.id, workerId, "bales", startDate, endDate),
    queryFn: async () => {
      const url = `/api/factory/workers/${workerId}/bales${baleQueryString ? `?${baleQueryString}` : ""}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch bales");
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: documents, isLoading: docsLoading } = useQuery<FactoryWorkerDocument[]>({
    queryKey: companyQueryKey("/api/factory/workers", selectedCompany?.id, workerId, "documents"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/documents`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch documents");
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: workerAdvances, isLoading: advancesLoading } = useQuery<FactoryWorkerAdvance[]>({
    queryKey: companyQueryKey("/api/factory/workers", selectedCompany?.id, workerId, "advances"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/advances`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch advances");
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
