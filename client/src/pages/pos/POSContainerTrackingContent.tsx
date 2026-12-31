// Extracted from ./POSContainerTracking.tsx
import { Columns3, FilterX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { SearchField } from "@/components/ui/search-field";
import { POSContainerTrackingFilterSelect, withAllOption } from "./POSContainerTrackingFilterSelect";
import { COLUMN_DEFS } from "./usePOSContainerTrackingState";
import { usePOSContainerTrackingState2 } from "./usePOSContainerTrackingState2";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

const DOCS_FILTER_OPTIONS = [
  ["all", "All docs"],
  ["received", "Docs received"],
  ["missing", "Docs not received"],
  ["sent", "Docs sent"],
  ["ready-not-sent", "Received, not sent"],
] as const;

type TrackingState = ReturnType<typeof usePOSContainerTrackingState2>;
type ColumnsMenuProps = Pick<TrackingState, "isColumnVisible" | "toggleColumn">;
type FilterFieldsProps = ColumnsMenuProps &
  Pick<
    TrackingState,
    | "agentFilter"
    | "agentOptions"
    | "docsFilter"
    | "setAgentFilter"
    | "setDocsFilter"
    | "setStatusFilter"
    | "setSupplierFilter"
    | "setTransporterFilter"
    | "statusFilter"
    | "statusOptions"
    | "supplierFilter"
    | "supplierOptions"
    | "transporterFilter"
    | "transporterOptions"
  >;

/** Which columns the container list shows. */
function ContainerColumnsMenu({ isColumnVisible, toggleColumn }: ColumnsMenuProps) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="w-full gap-2" data-testid="button-pos-container-columns">
          <Columns3 className="h-4 w-4" aria-hidden="true" />
          {t("pos.pOSContainerTrackingContent.columns")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{t("pos.pOSContainerTrackingContent.visibleColumns")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {COLUMN_DEFS.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.key}
            checked={isColumnVisible(column.key)}
            disabled={column.key === "container"}
            onCheckedChange={() => toggleColumn(column.key)}
            onSelect={(event) => event.preventDefault()}
          >
            {column.label}
            {column.key === "container" ? ` ${t("pos.fixed")}` : ""}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The five filters and the column chooser: in the page on wide screens, in the Filters sheet on phones. */
function ContainerFilterFields({
  agentFilter,
  agentOptions,
  docsFilter,
  setAgentFilter,
  setDocsFilter,
  setStatusFilter,
  setSupplierFilter,
  setTransporterFilter,
  statusFilter,
  statusOptions,
  supplierFilter,
  supplierOptions,
  transporterFilter,
  transporterOptions,
  ...columns
}: FilterFieldsProps) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <POSContainerTrackingFilterSelect
        label={t("pos.pOSContainerTrackingContent.supplier")}
        testId="select-pos-container-supplier"
        value={supplierFilter}
        onChange={setSupplierFilter}
        options={withAllOption(t("pos.allSuppliers"), supplierOptions)}
      />
      <POSContainerTrackingFilterSelect
        label={t("pos.pOSContainerTrackingContent.status")}
        testId="select-pos-container-status"
        value={statusFilter}
        onChange={setStatusFilter}
        options={withAllOption(t("pos.allStatuses"), statusOptions)}
      />
      <POSContainerTrackingFilterSelect
        label={t("pos.pOSContainerTrackingContent.docs")}
        testId="select-pos-container-docs"
        value={docsFilter}
        onChange={setDocsFilter}
        options={DOCS_FILTER_OPTIONS}
      />
      <POSContainerTrackingFilterSelect
        label={t("pos.pOSContainerTrackingContent.transporter")}
        testId="select-pos-container-transporter"
        value={transporterFilter}
        onChange={setTransporterFilter}
        options={withAllOption(t("pos.allTransporters"), transporterOptions)}
      />
      <POSContainerTrackingFilterSelect
        label={t("pos.pOSContainerTrackingContent.agent")}
        testId="select-pos-container-agent"
        value={agentFilter}
        onChange={setAgentFilter}
        options={withAllOption(t("pos.allAgents"), agentOptions)}
      />
      <ContainerColumnsMenu {...columns} />
    </div>
  );
}

export function POSContainerTrackingContent({
  clearFilters,
  hasActiveFilters,
  search,
  setSearch,
  ...fields
}: FilterFieldsProps & Pick<TrackingState, "clearFilters" | "hasActiveFilters" | "search" | "setSearch">) {
  const { t } = useModuleTranslation(posCatalog);
  const { t: filterText } = useApplicationLanguage();

  const activeCount = [
    fields.supplierFilter,
    fields.statusFilter,
    fields.docsFilter,
    fields.transporterFilter,
    fields.agentFilter,
  ].filter((value) => value !== "all").length;
  const searchField = (
    <SearchField
      value={search}
      onValueChange={setSearch}
      placeholder={t("pos.pOSContainerTrackingContent.searchContainerSupplierTruckLocationAgent")}
      wrapperClassName="min-w-0 flex-1"
      className="h-9"
      data-testid="input-pos-container-search"
    />
  );

  return (
    <div className="pos-container-filters shrink-0">
      <MobileFilters
        label={filterText("mobileFilters.open")}
        quick={searchField}
        activeCount={activeCount}
        canClear={hasActiveFilters}
        onClear={clearFilters}
        data-testid="pos-container-filters"
      >
        {(layout) => (
          <>
            {layout === "inline" && (
              <div className="flex items-center gap-2">
                {searchField}

                {hasActiveFilters ? (
                  <Button variant="ghost" className="shrink-0 gap-2" onClick={clearFilters}>
                    <FilterX className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{t("pos.pOSContainerTrackingContent.clear")}</span>
                  </Button>
                ) : null}
              </div>
            )}
            <ContainerFilterFields {...fields} />
          </>
        )}
      </MobileFilters>
    </div>
  );
}
