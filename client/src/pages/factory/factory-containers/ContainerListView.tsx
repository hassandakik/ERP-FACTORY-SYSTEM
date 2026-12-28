import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Container, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { getContainerStatusLabel } from "./otwHelpers";
import { containerTotalValue, type ContainerListViewProps } from "./ContainerListViewHelpers";
import { useContainerListViewState } from "./useContainerListViewState";
import { ContainerListViewTableBody } from "./ContainerListViewTableBody";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const STATUS_FILTER = {
  get "aria-label"() {
    return factoryContainersText("factory-containers.status");
  },
  "data-testid": "select-filter-status",
} as const;

function ContainerListHead({
  filteredContainers,
  selectedIds,
  setSelectedIds,
}: Pick<ContainerListViewProps, "selectedIds" | "setSelectedIds"> & {
  filteredContainers: NonNullable<ContainerListViewProps["filteredContainers"]>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-card dark:bg-slate-900">
      <TableRow className="border-b border-border/70 bg-blue-500/5 hover:bg-blue-500/5 dark:bg-slate-800/70 dark:hover:bg-slate-800/70">
        <TableHead className="w-10 py-2">
          <Checkbox
            checked={filteredContainers.length > 0 && filteredContainers.every((c) => selectedIds.has(c.id))}
            onCheckedChange={(checked) => {
              if (checked) setSelectedIds(() => new Set(filteredContainers.map((c) => c.id)));
              else setSelectedIds(() => new Set());
            }}
            aria-label={t("factory-containers.selectAll")}
            data-testid="checkbox-select-all"
          />
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-containers.container")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("commission")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("weightKg")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("totalValue")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("status")}
        </TableHead>
        <TableHead className="w-24 text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("actions")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function ContainerListView({
  containers,
  filteredContainers,
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  hasActiveFilters,
  onResetFilters,
  expandedSuppliers,
  setExpandedSuppliers,
  selectedIds,
  setSelectedIds,
  onView,
  onEdit,
  onDelete,
  onPostOffload,
  onReverseOffload,
  columnControls,
}: ContainerListViewProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { recordChanges, recordChangeReason, toggleSupplier, groups } = useContainerListViewState({
    filteredContainers,
    setExpandedSuppliers,
  });

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/70 bg-card/95 shadow-sm dark:border-blue-200/10 dark:bg-slate-900/60"
      aria-label={t("factory-containers.allFactoryContainers")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-blue-500/5 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300">
            <Container className="h-5 w-5" />
          </span>
          <span className="text-sm font-semibold tracking-tight sm:text-base">
            {tNode("factory-containers.containers", {
              count: filteredContainers?.length || 0,
              value:
                filteredContainers?.length !== containers?.length
                  ? ` ${t("factory-containers.of", { count: String(containers?.length) })}`
                  : "",
            })}
          </span>
        </div>
        <DataTableToolbar
          search={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={t("factory-containers.searchContainers")}
          searchTestId="input-search-containers"
          mobileFilters
          filterLabel={t("factory-containers.containerFilters")}
          activeFilterCount={statusFilter !== "all" ? 1 : 0}
          onResetFilters={onResetFilters}
          className="mb-0"
          filters={<ContainerStatusSelect statusFilter={statusFilter} setStatusFilter={setStatusFilter} />}
          actions={
            <>
              {hasActiveFilters && (
                <Button variant="outline" type="button" onClick={onResetFilters} data-testid="button-reset-filters">
                  <RotateCcw className="me-2 h-4 w-4" />
                  {t("factory-containers.resetFilters")}
                </Button>
              )}
              <RowsExportMenu
                title={t("factory-containers.factoryContainers")}
                rows={groups.flatMap((group) => group.containers)}
                columns={[
                  {
                    header: t("factory-containers.supplier"),
                    value: (c) => c.supplierName || t("factory-containers.noSupplier"),
                  },
                  { header: t("factory-containers.container"), value: (c) => c.containerNumber },
                  {
                    header: t("factory-containers.commission"),
                    value: (c) =>
                      parseFloat(c.commissionAmount || "0") > 0
                        ? `${c.commissionCurrencyCode || "USD"} ${formatNumber(parseFloat(c.commissionAmount || "0"))}`
                        : null,
                  },
                  {
                    header: t("factory-containers.weightKg"),
                    value: (c) => (parseFloat(c.totalKg || "0") > 0 ? parseFloat(c.totalKg || "0") : null),
                    type: "number",
                  },
                  { header: t("factory-containers.currency"), value: (c) => c.currencyCode || "USD" },
                  {
                    header: t("factory-containers.totalValue"),
                    value: (c) => (containerTotalValue(c) > 0 ? containerTotalValue(c) : null),
                    type: "number",
                  },
                  { header: t("factory-containers.status"), value: (c) => getContainerStatusLabel(c.status) },
                ]}
                resource="factory.containers"
                size="default"
                data-testid="button-export-factory-containers"
              />
            </>
          }
        />
      </div>

      <div className="px-4 pt-3 empty:hidden sm:px-5">{columnControls}</div>
      <div data-horizontal-scroll="true" className="overflow-x-auto">
        {filteredContainers && filteredContainers.length > 0 ? (
          <Table mobileLayout="cards" wrapperClassName="overflow-visible rounded-none border-0">
            <ContainerListHead
              filteredContainers={filteredContainers}
              selectedIds={selectedIds}
              setSelectedIds={setSelectedIds}
            />
            <ContainerListViewTableBody
              expandedSuppliers={expandedSuppliers}
              groups={groups}
              onDelete={onDelete}
              onEdit={onEdit}
              onPostOffload={onPostOffload}
              onReverseOffload={onReverseOffload}
              onView={onView}
              recordChangeReason={recordChangeReason}
              recordChanges={recordChanges}
              selectedIds={selectedIds}
              setSelectedIds={setSelectedIds}
              toggleSupplier={toggleSupplier}
            />
          </Table>
        ) : (
          <NoMatchingContainersSection containers={containers} />
        )}
      </div>
    </section>
  );
}

function NoMatchingContainersSection({ containers }: { containers: ContainerListViewProps["containers"] }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <EmptyState
      icon={Container}
      title={
        containers && containers.length > 0
          ? t("factory-containers.noMatchingContainers")
          : t("factory-containers.noFactoryContainersYet")
      }
      description={
        containers && containers.length > 0
          ? t("factory-containers.tryAdjustingYourSearch")
          : t("factory-containers.addYourFirstContainer")
      }
      className="rounded-none border-0"
    />
  );
}

function ContainerStatusSelect({
  statusFilter,
  setStatusFilter,
}: {
  statusFilter: string;
  setStatusFilter: (v: string) => void;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Select value={statusFilter} onValueChange={setStatusFilter}>
      <SelectTrigger className="w-40 rounded-lg border-border/70 bg-background/80 shadow-sm" {...STATUS_FILTER}>
        <SelectValue placeholder={t("factory-containers.allStatuses")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t("factory-containers.allStatuses")}</SelectItem>
        <SelectItem value="PENDING">{uiLabel("pending")}</SelectItem>
        <SelectItem value="IN_TRANSIT">{t("factory-containers.inTransit")}</SelectItem>
        <SelectItem value="AVAILABLE">{uiLabel("available")}</SelectItem>
        <SelectItem value="OFFLOADED">{uiLabel("offloaded")}</SelectItem>
        <SelectItem value="HAS_WEIGHT">{t("factory-containers.hasWeight")}</SelectItem>
        <SelectItem value="NO_WEIGHT">{t("factory-containers.noWeight")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
