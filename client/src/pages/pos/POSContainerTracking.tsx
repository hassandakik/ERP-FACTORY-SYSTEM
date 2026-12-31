import { CheckCircle2, FileClock, MapPin, PackageSearch, Snowflake, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import "@/styles/palette/pos.css";
import "@/styles/pos-container-premium.css";
import { COLUMN_DEFS, supplierLabel, type PosContainerRow, type PosUserContext } from "./usePOSContainerTrackingState";
import { daysSincePortDeparture } from "./portDeparture";
import { usePOSContainerTrackingState2 } from "./usePOSContainerTrackingState2";
import { POSContainerTrackingSection } from "./POSContainerTrackingSection";
import { POSContainerTrackingPosContainerMobileList } from "./POSContainerTrackingPosContainerMobileList";
import { POSContainerTrackingContent } from "./POSContainerTrackingContent";
import { usePosTrackingHeaderFilters } from "./usePosTrackingHeaderFilters";
import type { ColumnKey } from "./usePOSContainerTrackingStateHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

import { type JSX } from "react";

export default function POSContainerTracking(props: { posUser?: PosUserContext }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const {
    agentFilter,
    agentOptions,
    clearFilters,
    data,
    departureEditorProps,
    docsFilter,
    dt,
    error,
    formatDisplayDate,
    hasActiveFilters,
    isColumnVisible,
    isError,
    isLoading,
    search,
    setAgentFilter,
    setDocsFilter,
    setLocation,
    setSearch,
    setStatusFilter,
    setSupplierFilter,
    setTransporterFilter,
    statusFilter,
    statusOptions,
    summary,
    supplierFilter,
    supplierOptions,
    todayISO,
    toggleColumn,
    transporterFilter,
    transporterOptions,
    visibleColumns,
    visibleContainers: toolbarRows,
  } = usePOSContainerTrackingState2(props);
  const scope = JSON.stringify([props.posUser?.currentCompanyId, data?.assignedLocation?.id]);
  const headers = usePosTrackingHeaderFilters(toolbarRows, visibleColumns, scope, todayISO);
  const visibleContainers = headers.filteredRows;
  const filtersActive = hasActiveFilters || headers.active;
  const clearAllFilters = () => {
    clearFilters();
    headers.clear();
  };
  const toggleHeaderColumn = (field: ColumnKey) => {
    if (field !== "container" && isColumnVisible(field)) headers.hide(field);
    toggleColumn(field);
  };

  const exportValues = {
    container: (container: PosContainerRow) => container.containerNumber,
    supplier: (container: PosContainerRow) => supplierLabel(container),
    status: (container: PosContainerRow) => container.status,
    eta: (container: PosContainerRow) => (container.eta ? formatDisplayDate(container.eta) : null),
    portDeparture: (container: PosContainerRow) =>
      container.portDepartureDate ? formatDisplayDate(container.portDepartureDate) : null,
    daysSinceDeparture: (container: PosContainerRow) => daysSincePortDeparture(container.portDepartureDate, todayISO),
    truck: (container: PosContainerRow) => container.numberPlate,
    location: (container: PosContainerRow) => container.trackingLocation,
    agent: (container: PosContainerRow) => container.agent,
    transporter: (container: PosContainerRow) => container.transporter,
    docs: (container: PosContainerRow) => (container.docReceived ? t("pos.received") : t("pos.pending")),
    docsSent: (container: PosContainerRow) =>
      container.docsSentDate
        ? formatDisplayDate(container.docsSentDate)
        : container.docReceived
          ? t("pos.notSent")
          : null,
  } satisfies Record<ColumnKey, (container: PosContainerRow) => unknown>;

  return (
    <div
      className="pos-containers-page flex h-full min-h-0 flex-col gap-3 overflow-hidden p-3 max-md:h-auto max-md:overflow-visible phone-land:h-auto phone-land:overflow-visible sm:p-4"
      data-testid="pos-container-tracking-page"
    >
      <div className="pos-container-seasonal" aria-hidden="true">
        <Snowflake className="h-5 w-5" />
        <Snowflake className="mt-5 h-3 w-3" />
      </div>
      <PageHeader
        title={t("pos.pOSContainerTracking.containersOtw")}
        icon={<PackageSearch className="h-5 w-5" aria-hidden="true" />}
        meta={
          <>
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {data?.assignedLocation?.name
                  ? t("pos.onlyContainersAssignedTo", { name: data.assignedLocation.name })
                  : t("pos.onlyContainersForYour")}
              </span>
            </span>
            <span className="pos-containers-count" data-testid="text-pos-container-count">
              {data ? (
                <>
                  <Badge variant="secondary" data-pos-shown-badge="true">
                    {tNode("pos.pOSContainerTracking.shown", { count: visibleContainers.length })}
                  </Badge>
                  <span>{tNode("pos.pOSContainerTracking.active", { total: data.total })}</span>
                </>
              ) : null}
            </span>
          </>
        }
      >
        <RowsExportMenu
          title={t("pos.pOSContainerTracking.containersOtw")}
          rows={visibleContainers}
          columns={COLUMN_DEFS.filter((column) => isColumnVisible(column.key)).map((column) => ({
            header: column.label,
            type: column.key === "daysSinceDeparture" ? ("number" as const) : undefined,
            value: exportValues[column.key],
          }))}
          disabled={isError || isLoading || visibleContainers.length === 0}
          resource="retail.pos"
          data-testid="button-export-pos-containers"
        />
      </PageHeader>

      <div className="pos-container-kpis grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="pos-container-kpi" data-kpi-tone="violet">
          <span className="pos-container-kpi-icon">
            <PackageSearch className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="pos-container-kpi-label">{t("pos.pOSContainerTracking.active2")}</p>
            <p className="pos-container-kpi-value">{isLoading ? "—" : summary.total}</p>
          </div>
        </div>
        <div className="pos-container-kpi" data-kpi-tone="orange">
          <span className="pos-container-kpi-icon">
            <Truck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="pos-container-kpi-label">{t("pos.pOSContainerTracking.truckAssigned")}</p>
            <p className="pos-container-kpi-value">{isLoading ? "—" : summary.withTruck}</p>
          </div>
        </div>
        <div className="pos-container-kpi" data-kpi-tone="green">
          <span className="pos-container-kpi-icon">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="pos-container-kpi-label">{t("pos.pOSContainerTracking.docsReceived")}</p>
            <p className="pos-container-kpi-value">{isLoading ? "—" : summary.docsReceived}</p>
          </div>
        </div>
        <div className="pos-container-kpi" data-kpi-tone="blue">
          <span className="pos-container-kpi-icon">
            <FileClock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="pos-container-kpi-label">{t("pos.pOSContainerTracking.docsToSend")}</p>
            <p className="pos-container-kpi-value">{isLoading ? "—" : summary.docsReadyNotSent}</p>
          </div>
        </div>
      </div>

      <POSContainerTrackingContent
        agentFilter={agentFilter}
        agentOptions={agentOptions}
        clearFilters={clearAllFilters}
        docsFilter={docsFilter}
        hasActiveFilters={filtersActive}
        isColumnVisible={isColumnVisible}
        search={search}
        setAgentFilter={setAgentFilter}
        setDocsFilter={setDocsFilter}
        setSearch={setSearch}
        setStatusFilter={setStatusFilter}
        setSupplierFilter={setSupplierFilter}
        setTransporterFilter={setTransporterFilter}
        statusFilter={statusFilter}
        statusOptions={statusOptions}
        supplierFilter={supplierFilter}
        supplierOptions={supplierOptions}
        toggleColumn={toggleHeaderColumn}
        transporterFilter={transporterFilter}
        transporterOptions={transporterOptions}
      />

      {!isLoading && !isError && <ColumnFilters headers={headers} isColumnVisible={isColumnVisible} />}
      <POSContainerTrackingPosContainerMobileList
        departureEditorProps={departureEditorProps}
        dt={dt}
        error={error}
        formatDisplayDate={formatDisplayDate}
        isColumnVisible={isColumnVisible}
        isError={isError}
        isLoading={isLoading}
        setLocation={setLocation}
        todayISO={todayISO}
        visibleContainers={visibleContainers}
      />
      <POSContainerTrackingSection
        renderColumnFilter={(field) => headers.render(field, "desktop")}
        departureEditorProps={departureEditorProps}
        error={error}
        formatDisplayDate={formatDisplayDate}
        hasActiveFilters={filtersActive}
        isColumnVisible={isColumnVisible}
        isError={isError}
        isLoading={isLoading}
        setLocation={setLocation}
        todayISO={todayISO}
        visibleColumns={visibleColumns}
        visibleContainers={visibleContainers}
      />
    </div>
  );
}

function ColumnFilters({
  headers,
  isColumnVisible,
}: {
  headers: {
    active: boolean;
    filteredRows: PosContainerRow[];
    render: (field: ColumnKey, surface: "desktop" | "mobile") => JSX.Element;
    clear: () => string | undefined;
    hide: (field: ColumnKey) => void;
  };
  isColumnVisible: (key: ColumnKey) => boolean;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <details className="shrink-0 rounded border p-2 md:hidden phone-land:block">
      <summary className="cursor-pointer text-sm">
        {t("pos.pOSContainerTracking.columnFilters")}
        {headers.active ? ` ${t("pos.active")}` : ""}
      </summary>
      <PhoneFilterRow>
        {COLUMN_DEFS.filter((column) => isColumnVisible(column.key)).map(({ key }) => (
          <span key={key}>{headers.render(key, "mobile")}</span>
        ))}
      </PhoneFilterRow>
    </details>
  );
}
