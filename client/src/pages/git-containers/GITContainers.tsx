import type { TrackingColumnField } from "@shared/trackingColumnHeaders";
import { TrackingColumnFilter, TrackingRowsExport, visibleTrackingHeaderFields } from "./TrackingColumnFilters";
import { ChangeEvent } from "react";
import { Redirect } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Ship, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { isBlockingQueryError } from "@/lib/abortError";
import { ContainerDrawer } from "./ContainerDrawer";
import { ContainerTable } from "./ContainerTable";
import { countGitContainerFilters } from "./FilterBar";
import { ImportResultBanner } from "./ImportResultBanner";
import { useGITContainersState } from "./useGITContainersState";
import { GITContainersSection, GITContainersSection2 } from "./GITContainersSection";
import { GITContainersActiveFilterChips, buildGITContainersFilterChips } from "./GITContainersFilterChips";
import { GITContainersFilterPanels } from "./GITContainersFilterPanels";
import { GITContainersToolbar } from "./GITContainersToolbar";
import { sendGitContainersToWhatsApp } from "./gitContainersWhatsApp";
import { voidAsync } from "@/lib/voidAsync";

export default function GITContainers(props: { embedded?: boolean }) {
  const state = useGITContainersState(props);
  const {
    agentFilters,
    allCompanies,
    allContainers,
    arrived,
    atPort,
    atSea,
    colVis,
    headerFilterQuery,
    setHeaderFilterQuery,
    headerScope,
    headerQueryUrl,
    canExportCompleteRows,
    companyFilter,
    containerFilters,
    data,
    delayed,
    delayedFilter,
    docsFilter,
    drawerContainer,
    drawerOpen,
    embedded,
    error,
    etaFilter,
    fileInputRef,
    filteredContainers,
    freightFilter,
    importMutation,
    importResult,
    inTransit,
    isAllowed,
    isError,
    isLoading,
    isProperties,
    isViewOnly,
    leftDar,
    locationFilters,
    notesFilter,
    offloadOverdue,
    openDrawer,
    printRef,
    refetch,
    restrictedToCurrentCompany,
    setAgentFilters,
    setAllCompanies,
    setCompanyFilter,
    setContainerFilters,
    setDelayedFilter,
    setDocsFilter,
    setDrawerOpen,
    setEtaFilter,
    setFreightFilter,
    setImportResult,
    setLocationFilters,
    setNotesFilter,
    setSearch,
    setShowFilters,
    setSortOrder,
    setSupplierFilters,
    setTransporterFilters,
    setTruckFilters,
    setWaSending,
    sortOrder,
    supplierFilters,
    toast,
    totalCost,
    totalTransport,
    totalDuty,
    transporterFilters,
    truckFilters,
    undoImportMutation,
    user,
    userLoading,
  } = state;

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    importMutation.mutate(file);
    e.target.value = "";
  }

  const gitFilterCount = countGitContainerFilters({
    companyFilter,
    containerFilters,
    supplierFilters,
    transporterFilters,
    agentFilters,
    truckFilters,
    locationFilters,
    docsFilter,
    delayedFilter,
    freightFilter,
    etaFilter,
    notesFilter,
    sortOrder,
  });

  const activeFilterChips = buildGITContainersFilterChips(state);

  function clearFilters() {
    setCompanyFilter("ALL");
    setContainerFilters([]);
    setSupplierFilters([]);
    setTransporterFilters([]);
    setAgentFilters([]);
    setTruckFilters([]);
    setLocationFilters([]);
    setDocsFilter("ALL");
    setDelayedFilter("ALL");
    setFreightFilter("ALL");
    setEtaFilter("ALL");
    setNotesFilter("ALL");
    setSortOrder("DEFAULT");
    setSearch("");
    setHeaderFilterQuery(null);
  }

  async function sendToWhatsApp() {
    await sendGitContainersToWhatsApp({ setWaSending, toast });
  }

  if (userLoading)
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="space-y-3 w-full max-w-sm">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    );
  if (!isAllowed) return <Redirect replace to="/" />;

  if (!user || isLoading) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        {!embedded && <PageHeader title="Containers OTW" subtitle="Active container logistics and tracking" />}
        <div className="flex-1 flex items-center justify-center">
          <p className="text-sm text-muted-foreground">Loading containers…</p>
        </div>
      </div>
    );
  }

  // A cancelled request never failed, and a failed refetch that left the last
  // page on screen does not warrant replacing it with an error screen.
  if (isBlockingQueryError(isError ? error : null, allContainers.length > 0)) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        {!embedded && <PageHeader title="Containers OTW" subtitle="Active container logistics and tracking" />}
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center space-y-2">
            <AlertTriangle className="h-8 w-8 text-destructive-soft-foreground mx-auto" />
            <p className="text-sm font-medium">Failed to load containers</p>
            <p className="text-xs text-muted-foreground">{error instanceof Error ? error.message : "Unknown error"}</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()} data-testid="button-containers-retry">
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const fields = visibleTrackingHeaderFields(colVis);
  const headerMenu = (field: TrackingColumnField, surface: "desktop" | "mobile") => (
    <TrackingColumnFilter
      key={field}
      field={field}
      surface={surface}
      query={headerFilterQuery}
      scope={headerScope}
      queryUrl={headerQueryUrl}
      onChange={setHeaderFilterQuery}
    />
  );
  const sessionCompanyId = data?.mode === "single" && data.companyId ? data.companyId : null;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 min-h-0 overflow-hidden p-3 sm:p-4 flex flex-col gap-3">
        {!embedded && (
          <div className="shrink-0">
            <PageHeader
              title="Containers OTW"
              subtitle="Active container logistics and tracking"
              icon={<Ship className="h-5 w-5" aria-hidden="true" />}
            />
          </div>
        )}
        {/* ── Company Mode ── (narrow phones: two equal segments, count underneath) */}
        <GITContainersSection2
          allCompanies={allCompanies}
          data={data}
          restrictedToCurrentCompany={restrictedToCurrentCompany}
          setAllCompanies={setAllCompanies}
          setCompanyFilter={setCompanyFilter}
        />

        {/* ── Summary Cards ── (narrow phones: two columns; landscape keeps the wrapping row) */}
        <GITContainersSection
          arrived={arrived}
          atPort={atPort}
          atSea={atSea}
          data={data}
          delayed={delayed}
          filteredContainers={filteredContainers}
          inTransit={inTransit}
          leftDar={leftDar}
          offloadOverdue={offloadOverdue}
          totalCost={totalCost}
          totalTransport={totalTransport}
          totalDuty={totalDuty}
        />

        {/* ── Search + Filters Toggle ── (narrow phones: search row, then paired controls) */}
        <GITContainersToolbar state={state} gitFilterCount={gitFilterCount} sendToWhatsApp={sendToWhatsApp} />

        <div className="flex shrink-0 flex-wrap items-center gap-1" aria-label="Tracking column filters and export">
          <div className="flex w-full min-w-0 gap-1 overflow-x-auto sm:hidden phone-land:flex [&>button]:shrink-0">
            {fields.map((field) => headerMenu(field, "mobile"))}
          </div>
          {headerFilterQuery && (
            <Button type="button" variant="outline" size="sm" onClick={() => setHeaderFilterQuery(null)}>
              Clear column filters
            </Button>
          )}
          <TrackingRowsExport
            rows={filteredContainers}
            fields={fields}
            ready={canExportCompleteRows}
            allCompanies={allCompanies}
          />
        </div>

        {activeFilterChips.length > 0 && (
          <GITContainersActiveFilterChips
            activeFilterChips={activeFilterChips}
            clearFilters={clearFilters}
            setShowFilters={setShowFilters}
          />
        )}

        <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx,.csv" onChange={handleFileChange} />

        <GITContainersFilterPanels state={state} gitFilterCount={gitFilterCount} clearFilters={clearFilters} />

        <ImportResultBanner
          importResult={importResult}
          setImportResult={setImportResult}
          undoImportMutation={undoImportMutation}
        />

        <div className="flex-1 min-h-0">
          <ContainerTable
            containers={filteredContainers}
            colVis={colVis}
            sessionCompanyId={sessionCompanyId}
            readOnly={isViewOnly || (isProperties && allCompanies)}
            propertiesMode={isProperties}
            onOpenDrawer={voidAsync(openDrawer)}
            renderColumnHeader={(field) => headerMenu(field, "desktop")}
            printRef={printRef}
          />
        </div>
      </div>

      <ContainerDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        container={drawerContainer}
        sessionCompanyId={sessionCompanyId}
        readOnly={isViewOnly || (isProperties && allCompanies)}
      />
    </div>
  );
}
