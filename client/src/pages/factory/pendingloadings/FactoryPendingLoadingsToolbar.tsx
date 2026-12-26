// Extracted from ./FactoryPendingLoadings.tsx
import { Button } from "@/components/ui/button";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import { keyStartsWith } from "@/lib/queryClient";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PendingLoadingsExport } from "./PendingLoadingsExport";
import { SearchField } from "@/components/ui/search-field";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { QueryClient } from "@tanstack/query-core";
import type { PendingLoad } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

type FactoryPendingLoadingsToolbarProps = {
  searchTerm: string;
  setSearchTerm: Dispatch<SetStateAction<string>>;
  sortOrder: "newest" | "oldest" | "bales";
  setSortOrder: Dispatch<SetStateAction<"newest" | "oldest" | "bales">>;
  customerFilter: string;
  setCustomerFilter: Dispatch<SetStateAction<string>>;
  customerNames: Map<number, string>;
  queryClient: QueryClient;
  groups: Map<number, { customerId: number; customerName: string; loads: PendingLoad[] }>;
  formatDate: (dateStr: string | null) => string;
};

export function FactoryPendingLoadingsToolbar({
  searchTerm,
  setSearchTerm,
  sortOrder,
  setSortOrder,
  customerFilter,
  setCustomerFilter,
  customerNames,
  queryClient,
  groups,
  formatDate,
}: FactoryPendingLoadingsToolbarProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/60 bg-card p-2 shadow-sm sm:gap-3">
      <SearchField
        value={searchTerm}
        onValueChange={setSearchTerm}
        placeholder={t("factory-loading.searchCustomerLoadingProforma")}
        wrapperClassName="min-w-44 flex-1 sm:max-w-xl"
        className="h-10 rounded-xl border-border/80 bg-background"
        aria-label={t("factory-loading.searchPendingLoadings")}
        data-testid="input-pending-loadings-search"
      />
      <Select value={sortOrder} onValueChange={(value) => setSortOrder(value as "newest" | "oldest" | "bales")}>
        <SelectTrigger
          className="h-10 w-full rounded-xl sm:w-52"
          aria-label={t("factory-loading.sortPendingLoadings")}
          data-testid="select-pending-loadings-sort"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="newest">{t("factory-loading.startedNewest")}</SelectItem>
          <SelectItem value="oldest">{t("factory-loading.startedOldest")}</SelectItem>
          <SelectItem value="bales">{t("factory-loading.mostBales")}</SelectItem>
        </SelectContent>
      </Select>
      <Select value={customerFilter} onValueChange={setCustomerFilter}>
        <SelectTrigger
          className="h-10 w-full rounded-xl sm:w-48"
          aria-label={t("factory-loading.filterByCustomer")}
          data-testid="select-pending-loadings-customer"
        >
          <SlidersHorizontal className="me-2 h-4 w-4 shrink-0" />
          <SelectValue placeholder={t("factory-loading.allCustomers")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("factory-loading.allCustomers")}</SelectItem>
          {Array.from(customerNames.entries())
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([id, name]) => (
              <SelectItem key={id} value={String(id)}>
                {name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="icon"
        className="h-10 w-10 shrink-0 rounded-xl"
        title={t("factory-loading.refreshPendingLoadings")}
        aria-label={t("factory-loading.refreshPendingLoadings")}
        onClick={voidAsync(() =>
          queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) })
        )}
        data-testid="button-refresh-pending-loadings"
      >
        <RefreshCw className="h-4 w-4" />
      </Button>
      <PendingLoadingsExport rows={[...groups.values()].flatMap((g) => g.loads)} formatStarted={formatDate} />
    </div>
  );
}
