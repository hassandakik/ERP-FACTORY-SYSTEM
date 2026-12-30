import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { readCostCenterApi, type CostCenterCatalog } from "@/api/costCentersApi";
import { canAccessErpFeature, type ErpFeatureAccess } from "@/app/erpAccess";
import { DaybookFilterBar, type DaybookFilterChip } from "@/components/daybook/DaybookFilterBar";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FilterStateAction } from "@/hooks/use-paginated-filter-state";
import type { DaybookFiltersState } from "./filterState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

interface DaybookFiltersProps {
  periodFilter: PeriodFilterValue;
  setPeriodFilter: (v: PeriodFilterValue) => void;
  /**
   * The full filter slice from filterState.ts, including `sortOrder`. The
   * sort order itself is rendered by the table header, but the spread-based
   * `setFilters({ ...filters, ... })` calls below need it to survive.
   */
  filters: DaybookFiltersState["filters"];
  setFilters: (v: FilterStateAction<DaybookFiltersState["filters"]>) => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export function DaybookFilters({
  periodFilter,
  setPeriodFilter,
  filters,
  setFilters,
  hasActiveFilters,
  onResetFilters,
}: DaybookFiltersProps) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const { selectedCompany } = useCompany();
  // The cost-center filter reveals allocations, so it follows the same ERP
  // Accounts grant the server enforces on /api/cost-centers and ?costCenterId.
  const { data: erpAccess } = useQuery<ErpFeatureAccess>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
    staleTime: 30_000,
  });
  const canFilterByCostCenter =
    isRoleIn(MANAGEMENT_ROLES, selectedCompany?.role) && !!erpAccess && canAccessErpFeature(erpAccess, "accounts");
  const { data: centerCatalog } = useQuery<CostCenterCatalog>({
    queryKey: ["/api/cost-centers", selectedCompany?.id, false],
    queryFn: () => readCostCenterApi<CostCenterCatalog>("/api/cost-centers"),
    enabled: !!selectedCompany?.id && canFilterByCostCenter,
    staleTime: 30000,
  });
  const centers = costCenterOptions(centerCatalog);
  const hasActiveNonPeriodFilters = hasVoucherFilters(filters) || (filters.costCenterId || "all") !== "all";
  const { costCenterId, activeFilterCount } = summarizeFilters(filters);
  const resolveChips = () => [
    ...(filters.voucherType !== "all"
      ? [
          {
            id: "type",
            label: filters.voucherType,
            onRemove: () => setFilters({ ...filters, voucherType: "all" }),
            testId: "chip-type",
          },
        ]
      : []),
    ...(costCenterId !== "all"
      ? [
          {
            id: "cost-center",
            label: (
              <>
                {t("daybook.costCenter")} {centers.find((c) => String(c.id) === costCenterId)?.name || costCenterId}
              </>
            ),
            onRemove: () => setFilters({ ...filters, costCenterId: "all" }),
          },
        ]
      : []),
    ...(filters.statusFilter !== "all"
      ? [
          {
            id: "status",
            label: filters.statusFilter === "active" ? t("daybook.excludeOptional") : t("daybook.onlyOptional"),
            onRemove: () => setFilters({ ...filters, statusFilter: "all" }),
            testId: "chip-status",
          },
        ]
      : []),
    ...(filters.minAmount
      ? [
          {
            id: "min",
            label: <>{tNode("daybook.min", { minAmount: filters.minAmount })}</>,
            onRemove: () => setFilters({ ...filters, minAmount: "" }),
            testId: "chip-min",
          },
        ]
      : []),
    ...(filters.maxAmount
      ? [
          {
            id: "max",
            label: <>{tNode("daybook.max", { maxAmount: filters.maxAmount })}</>,
            onRemove: () => setFilters({ ...filters, maxAmount: "" }),
            testId: "chip-max",
          },
        ]
      : []),
    ...(filters.searchQuery
      ? [
          {
            id: "search",
            label: <>{tNode("daybook.search", { searchQuery: filters.searchQuery })}</>,
            onRemove: () => setFilters({ ...filters, searchQuery: "" }),
            testId: "chip-search",
          },
        ]
      : []),
  ];
  const chips: DaybookFilterChip[] = resolveChips();

  return (
    <DaybookFilterBar
      period={periodFilter}
      onPeriodChange={setPeriodFilter}
      scopeKey={`daybook:${selectedCompany?.id}:${selectedCompany?.companyType}`}
      search={filters.searchQuery}
      onSearchChange={(value) => setFilters({ ...filters, searchQuery: value })}
      searchPlaceholder={t("daybook.voucherOrDescription")}
      activeCount={activeFilterCount}
      chips={chips}
      hasActiveFilters={!!hasActiveFilters || hasActiveNonPeriodFilters}
      onClearFilters={onResetFilters}
    >
      <Select value={filters.voucherType} onValueChange={(value) => setFilters({ ...filters, voucherType: value })}>
        <SelectTrigger
          id="voucher-type"
          aria-label={t("daybook.voucherType")}
          data-testid="select-voucher-type"
          className="daybook-filter-control w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("daybook.allTypes")}</SelectItem>
          <SelectItem value="Sales">{t("daybook.sales")}</SelectItem>
          <SelectItem value="Purchase">{t("daybook.purchase")}</SelectItem>
          <SelectItem value="Payment">{t("daybook.payment")}</SelectItem>
          <SelectItem value="Receipt">{t("daybook.receipt")}</SelectItem>
          <SelectItem value="Journal">{t("daybook.journal")}</SelectItem>
          <SelectItem value="Contra">{t("daybook.contra")}</SelectItem>
          <SelectItem value="Stock Transfer">{t("daybook.stockTransfer")}</SelectItem>
          {selectedCompany?.companyType === "retail" && (
            <SelectItem value="Stock Receipt">{t("daybook.stockReceipt")}</SelectItem>
          )}
          <SelectItem value="Offload">{t("daybook.offload")}</SelectItem>
        </SelectContent>
      </Select>

      <StatusSelect filters={filters} setFilters={setFilters} />

      {canFilterByCostCenter && (
        <Select value={costCenterId} onValueChange={(value) => setFilters({ ...filters, costCenterId: value })}>
          <SelectTrigger
            id="cost-center-filter"
            aria-label={t("daybook.costCenterLabel")}
            data-testid="select-daybook-cost-center"
            className="daybook-filter-control w-full"
          >
            <SelectValue placeholder={t("daybook.allCostCenters")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("daybook.allCostCenters")}</SelectItem>
            {centers.map((center) => (
              <SelectItem key={center.id} value={String(center.id)}>
                {center.code} — {center.name}
              </SelectItem>
            ))}
            {costCenterId !== "all" && !centers.some((c) => String(c.id) === costCenterId) && (
              <SelectItem value={costCenterId}>{tNode("daybook.selectedCostCenter", { costCenterId })}</SelectItem>
            )}
          </SelectContent>
        </Select>
      )}
    </DaybookFilterBar>
  );
}

function StatusSelect({
  filters,
  setFilters,
}: {
  filters: DaybookFiltersProps["filters"];
  setFilters: DaybookFiltersProps["setFilters"];
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <Select
      value={filters.statusFilter}
      onValueChange={(value) => setFilters({ ...filters, statusFilter: value as "all" | "active" | "optional" })}
    >
      <SelectTrigger
        id="status-filter"
        aria-label={t("daybook.status")}
        data-testid="select-status-filter"
        className="daybook-filter-control w-full"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t("daybook.allEntries")}</SelectItem>
        <SelectItem value="active">{t("daybook.excludeOptional")}</SelectItem>
        <SelectItem value="optional">{t("daybook.onlyOptional")}</SelectItem>
      </SelectContent>
    </Select>
  );
}

function summarizeFilters(filters: {
  costCenterId: string;
  voucherType: string;
  statusFilter: "active" | "optional" | "all";
  minAmount: string;
  maxAmount: string;
}) {
  const costCenterId = filters.costCenterId || "all";
  const activeFilterCount = [
    filters.voucherType !== "all",
    filters.statusFilter !== "all",
    filters.costCenterId !== "all",
    !!filters.minAmount,
    !!filters.maxAmount,
  ].filter(Boolean).length;
  return { costCenterId, activeFilterCount };
}

function hasVoucherFilters(filters: {
  voucherType: string;
  searchQuery: string;
  minAmount: string;
  maxAmount: string;
  statusFilter: "active" | "optional" | "all";
}) {
  return (
    filters.voucherType !== "all" ||
    !!filters.searchQuery ||
    !!filters.minAmount ||
    !!filters.maxAmount ||
    filters.statusFilter !== "all"
  );
}

function costCenterOptions(centerCatalog: CostCenterCatalog | undefined) {
  return centerCatalog?.costCenters || [];
}
