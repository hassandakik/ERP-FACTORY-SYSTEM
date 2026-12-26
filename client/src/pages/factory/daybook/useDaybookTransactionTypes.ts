import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import { formatTxType } from "./daybookUtils";
import type { DaybookEntry } from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

type Options = {
  companyId?: number;
  startDate: string;
  endDate: string;
  currencyFilter: string;
  queryParams: URLSearchParams;
  entries: DaybookEntry[];
  complete: boolean;
  enabled: boolean;
};

export function useDaybookTransactionTypes(options: Options) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { companyId, startDate, endDate, currencyFilter, entries, queryParams } = options;
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const narrowed = ["txType", "optionalStatus", "search", "minAmount", "maxAmount"].some((key) => queryParams.has(key));
  // The complete date/currency result already contains every available type.
  // A narrowed list needs independent choices, as does a menu opened before the list arrives.
  const useEntries = !narrowed && options.complete;
  const choices = useQuery({
    queryKey: [API.factory.daybook.path, "filter-options", companyId, startDate, endDate, currencyFilter],
    enabled: options.enabled && !useEntries && (narrowed || typeMenuOpen),
    queryFn: async (context) => {
      const params = new URLSearchParams({ filterOptions: "true", startDate, endDate });
      if (currencyFilter !== "ALL") params.set("currencyCode", currencyFilter);
      const result = await getQueryFn<{ types?: unknown }>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/factory/daybook?${params}`],
      });
      if (!Array.isArray(result.types)) throw new Error(t("factory-books.invalidDaybookFilterOptions"));
      return result.types.filter((type): type is string => typeof type === "string");
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const availableTxTypes = useMemo(() => {
    const types = useEntries || !choices.data ? entries.map((entry) => entry.txType) : choices.data;
    return [...new Set(types.filter((type) => type && type !== "WORKER_EDITED"))].sort((a, b) =>
      formatTxType(a).localeCompare(formatTxType(b))
    );
  }, [useEntries, choices.data, entries]);
  return { availableTxTypes, setTypeMenuOpen, typeOptionsReady: choices.isSuccess && !choices.isFetching };
}
