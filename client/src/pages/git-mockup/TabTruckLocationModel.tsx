// Extracted from ./TabTruckLocation.tsx: state, queries and handlers for TabTruckLocation.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { cn } from "@/lib/utils";
import { useMemo, useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { Button } from "@/components/ui/button";
import { Building2, Layers3 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { gitContainersUrl } from "./helpers";
import type { GitContainersResponse, EnrichedContainerApi, CompanyViewMode } from "./types";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { groupTruckRows, sendTruckReportToWhatsApp, truckLocationRows } from "./truckLocationReport";

import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { isCompleteGitReport } from "./gitReportScope";
import { truckHeaderFields, truckHeaderKinds, truckHeaderLabels, truckHeaderValues } from "./gitTruckHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";

const truckColumns = defineLoadedTableColumns(
  truckHeaderFields,
  truckHeaderLabels,
  truckHeaderKinds,
  truckHeaderValues
);
const noContainers: EnrichedContainerApi[] = [];

function CompanyModeSelector({
  companyMode,
  setCompanyMode,
  restrictedViewer,
}: {
  companyMode: CompanyViewMode;
  setCompanyMode: (mode: CompanyViewMode) => void;
  restrictedViewer: boolean;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:h-auto max-sm:[&>button]:whitespace-normal max-sm:[&>button]:py-2">
      <span className="me-1 hidden text-xs font-medium text-muted-foreground sm:inline">{t("git-mockup.viewing")}</span>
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
        <Building2 className="me-1.5 h-3.5 w-3.5" />
        {t("git-mockup.myCompany")}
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
          <Layers3 className="me-1.5 h-3.5 w-3.5" />
          {t("git-mockup.allAccessibleCompanies")}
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
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const role = viewer?.currentRole ?? viewer?.role;
  const isTester = hasRolePermission(role, "restricted.erp_tester");
  const isViewer = isExistingRecordReadOnlyRole(role);
  const restrictedViewer = isTester || isViewer;
  const [selectedMode, setCompanyMode] = useState<CompanyViewMode>("session");
  const [waSending, setWaSending] = useState(false);
  const filters = useTruckLocationFilterState();
  const { searchQuery, truckView, statusFilter, shopFilter } = filters;
  const printRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const isPhone = useErpPhoneLayout();

  const companyMode = restrictedViewer ? "session" : selectedMode;
  const reportScope = JSON.stringify([viewer?.id, role, companyId, companyMode]);
  const queryUrl = gitContainersUrl({ allCompanies: companyMode === "all" });

  const { data, isPending, isError, isFetching, error, refetch } = useQuery<GitContainersResponse>({
    queryKey: [queryUrl, reportScope],
    enabled: !!viewer && companyId !== undefined,
    staleTime: 0,
    retry: 1,
  });

  const invalidScope = !!data && (companyId === undefined || !isCompleteGitReport(data, companyMode, companyId));
  const hasData = !!data && !invalidScope && !isError && !!viewer;
  const allContainers = hasData && data ? data.containers : noContainers;
  const {
    withTruck,
    noTruck,
    shops,
    shopOptions,
    statusOptions,
    visibleRows: toolbarRows,
    activeFilterCount,
  } = useMemo(
    () => truckLocationRows(allContainers, { truckView, statusFilter, shopFilter, searchQuery }),
    [allContainers, truckView, statusFilter, shopFilter, searchQuery]
  );
  const columnMenus = useLoadedTableColumnMenus(
    toolbarRows,
    truckColumns,
    JSON.stringify([reportScope, truckView]),
    "git-trucks-header"
  );
  const visibleRows = columnMenus.filteredRows;
  const visibleGroups = useMemo(() => groupTruckRows(visibleRows), [visibleRows]);

  const sendToWhatsApp = () => {
    if (!restrictedViewer && hasData && withTruck.length > 0)
      return sendTruckReportToWhatsApp(printRef, toast, setWaSending);
  };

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
    resetFilters: () => {
      columnMenus.clear();
      filters.resetFilters();
    },
    printRef,
    isPhone,
    isPending,
    isError: isError || invalidScope,
    isFetching,
    error: invalidScope ? new Error(gitMockupText("git-mockup.theServerDidNot")) : error,
    hasData,
    refetch,
    allContainers,
    withTruck,
    noTruck,
    shops,
    shopOptions,
    statusOptions,
    visibleRows,
    visibleGroups,
    columnMenus,
    activeFilterCount,
    sendToWhatsApp,
    modeSelector,
  };
}

export type TabTruckLocationModel = ReturnType<typeof useTabTruckLocationModel>;
