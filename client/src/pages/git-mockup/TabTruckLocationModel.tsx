// Extracted from ./TabTruckLocation.tsx: state, queries and handlers for TabTruckLocation.
import { cn } from "@/lib/utils";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { Button } from "@/components/ui/button";
import { Building2, Layers3 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { gitContainersUrl } from "./helpers";
import type { GitContainersResponse, EnrichedContainerApi, CompanyViewMode } from "./types";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { sendTruckReportToWhatsApp, truckLocationRows } from "./truckLocationReport";

function CompanyModeSelector({
  companyMode,
  setCompanyMode,
  restrictedViewer,
}: {
  companyMode: CompanyViewMode;
  setCompanyMode: (mode: CompanyViewMode) => void;
  restrictedViewer: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:h-auto max-sm:[&>button]:whitespace-normal max-sm:[&>button]:py-2">
      <span className="mr-1 hidden text-xs font-medium text-muted-foreground sm:inline">Viewing</span>
      <Button
        size="sm"
        variant={companyMode === "session" ? "default" : "outline"}
        className={cn(
          "rounded-lg shadow-none",
          companyMode === "session" &&
            "bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-600 dark:hover:bg-violet-500"
        )}
        onClick={() => setCompanyMode("session")}
        data-testid="btn-truck-mode-session"
      >
        <Building2 className="mr-1.5 h-3.5 w-3.5" />
        My Company
      </Button>
      {!restrictedViewer && (
        <Button
          size="sm"
          variant={companyMode === "all" ? "default" : "outline"}
          className={cn(
            "rounded-lg shadow-none",
            companyMode === "all" &&
              "bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-600 dark:hover:bg-violet-500"
          )}
          onClick={() => setCompanyMode("all")}
          data-testid="btn-truck-mode-all"
        >
          <Layers3 className="mr-1.5 h-3.5 w-3.5" />
          All Accessible Companies
        </Button>
      )}
    </div>
  );
}

function useTruckLocationFilterState() {
  const [searchQuery, setSearchQuery] = useState("");
  const [truckView, setTruckView] = useState<"with" | "without" | "all">("with");
  const [statusFilter, setStatusFilter] = useState("all");
  const [shopFilter, setShopFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);

  function resetFilters() {
    setSearchQuery("");
    setTruckView("with");
    setStatusFilter("all");
    setShopFilter("all");
  }

  return {
    searchQuery,
    setSearchQuery,
    truckView,
    setTruckView,
    statusFilter,
    setStatusFilter,
    shopFilter,
    setShopFilter,
    showFilters,
    setShowFilters,
    resetFilters,
  };
}

export function useTabTruckLocationModel() {
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const role = viewer?.currentRole ?? viewer?.role;
  const isTester = role === "ERP Tester";
  const isViewer = isExistingRecordReadOnlyRole(role);
  const restrictedViewer = isTester || isViewer;
  const [companyMode, setCompanyMode] = useState<CompanyViewMode>("session");
  const [waSending, setWaSending] = useState(false);
  const filters = useTruckLocationFilterState();
  const { searchQuery, truckView, statusFilter, shopFilter } = filters;
  const printRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const isPhone = useErpPhoneLayout();

  const queryUrl = gitContainersUrl({ allCompanies: companyMode === "all", includeOffloaded: true });

  const { data, isPending, isError, isFetching, error, refetch } = useQuery<GitContainersResponse>({
    queryKey: [queryUrl],
    staleTime: 60_000,
    retry: 1,
  });

  const allContainers: EnrichedContainerApi[] = data?.containers ?? [];
  const { withTruck, noTruck, shops, shopOptions, statusOptions, visibleRows, visibleShops, activeFilterCount } =
    truckLocationRows(allContainers, { truckView, statusFilter, shopFilter, searchQuery });

  const sendToWhatsApp = () => sendTruckReportToWhatsApp(printRef, toast, setWaSending);

  const modeSelector = (
    <CompanyModeSelector
      companyMode={companyMode}
      setCompanyMode={setCompanyMode}
      restrictedViewer={restrictedViewer}
    />
  );

  return {
    restrictedViewer,
    waSending,
    ...filters,
    printRef,
    isPhone,
    isPending,
    isError,
    isFetching,
    error,
    hasData: data !== undefined,
    refetch,
    allContainers,
    withTruck,
    noTruck,
    shops,
    shopOptions,
    statusOptions,
    visibleRows,
    visibleShops,
    activeFilterCount,
    sendToWhatsApp,
    modeSelector,
  };
}

export type TabTruckLocationModel = ReturnType<typeof useTabTruckLocationModel>;
