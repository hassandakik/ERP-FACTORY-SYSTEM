import { useDateFormat } from "@/contexts/DateFormatContext";
import { useLocation } from "wouter";
import { Package, Truck, Check, MapPin } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
// Split-out hooks
import { useContainerQueries } from "../containers/useContainerQueries";
import { useContainerNumberEdit } from "../containers/useContainerNumberEdit";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useContainerImportExport } from "../containers/useContainerImportExport";
import { useContainerSyncAll } from "../containers/useContainerSyncAll";
// Split-out components
import { useContainerFilters } from "../containers/useContainerFilters";
import { ContainerFilters } from "../containers/ContainerFilters";
import { ActiveContainersTable } from "../containers/ActiveContainersTable";
import { ContainerToolbar } from "../containers/ContainerToolbar";
import { canUsePropertiesCapability } from "@/properties/config/propertiesNavigation";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { ContainerSpView } from "../containers/ContainerSpView";
import { ContainerConfirmDialogs } from "../containers/ContainerConfirmDialogs";
import { getContainerTotalCost } from "../containers/containerTotalCost";
import { useMemo } from "react";
import type { Container } from "@shared/schema";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { voidAsync } from "@/lib/voidAsync";

const containerListFields = ["container", "supplier", "status", "importDate", "offloadDate"] as const;

function containerListColumns(supplierNames: ReadonlyMap<number, string>) {
  return defineLoadedTableColumns(
    containerListFields,
    {
      container: "Container",
      supplier: "Supplier",
      status: "Status",
      importDate: "Import Date",
      offloadDate: "Offloaded Date",
    },
    { container: "text", supplier: "text", status: "text", importDate: "date", offloadDate: "date" },
    {
      container: (row: Container) => row.containerNumber || null,
      supplier: (row: Container) => supplierNames.get(row.supplierId) ?? "Unknown",
      status: (row: Container) => row.status || null,
      importDate: (row: Container) => row.importDate || null,
      offloadDate: (row: Container) => row.offloadDate || null,
    }
  );
}

export default function Containers() {
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const [, setLocation] = useLocation();

  const isProperties = selectedCompany?.companyType === "properties";
  const isSupplierPartner = selectedCompany?.companyType === "supplier_partner";
  const isFactory = selectedCompany?.companyType === "factory" || selectedCompany?.companyType === "factory_v2";

  const {
    allContainers,
    soldContainers,
    spContainersQuery,
    suppliers,
    isLoading,
    containersError,
    containersFetching,
    hasLoadedContainers,
    hasLoadedSuppliers,
    refetchContainers,
    hideContainerCosts,
    canExportCosts,
  } = useContainerQueries(selectedCompany, isSupplierPartner, isFactory);

  const {
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    supplierFilter,
    setSupplierFilter,
    destinationFilter,
    setDestinationFilter,
    destinationNames,
    containers,
    clearFilters,
  } = useContainerFilters(allContainers, soldContainers);

  const getSupplierName = (supplierId: number) => {
    const supplier = suppliers.find((s) => s.id === supplierId);
    return supplier ? supplier.legalName : "Unknown";
  };
  const supplierNames = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id, supplier.legalName])),
    [suppliers]
  );
  const listColumns = useMemo(() => containerListColumns(supplierNames), [supplierNames]);
  const listHeaders = useLoadedTableColumnMenus(
    hasLoadedContainers && hasLoadedSuppliers ? containers : [],
    listColumns,
    `erp-containers:${selectedCompany?.id ?? "none"}`,
    "erp-containers"
  );
  const columnRulesReady = hasLoadedContainers && hasLoadedSuppliers;
  const displayedContainers = columnRulesReady ? listHeaders.filteredRows : containers;

  const numberEdit = useContainerNumberEdit();
  // View Only and Create Only cannot rename containers or re-sync their vouchers.
  const { allowed: canChangeExistingRecords } = useExistingRecordChangeAccess();
  const syncAll = useContainerSyncAll();
  const importExport = useContainerImportExport({
    containers: displayedContainers,
    filteredOtwContainers: displayedContainers.filter((container) => container.status === "OTW"),
    getSupplierName,
    formatDisplayDate,
    canExportCosts,
    canExportFiltered: columnRulesReady,
  });

  const loadError = containersError || (isSupplierPartner ? spContainersQuery.error : null);
  const hasLoadedSources = hasLoadedContainers && (!isSupplierPartner || spContainersQuery.data !== undefined);
  const containerErrorState = loadError && (
    <ErrorState
      title="Cannot load containers for the selected company"
      description={hasLoadedSources ? "Showing the last loaded containers." : loadError.message}
      actionLabel="Retry loading containers"
      onAction={() => {
        if (containersError) void refetchContainers();
        if (isSupplierPartner && spContainersQuery.isError) void spContainersQuery.refetch();
      }}
      actionPending={
        (!!containersError && containersFetching) ||
        (isSupplierPartner && spContainersQuery.isError && spContainersQuery.isFetching)
      }
    />
  );

  if (isSupplierPartner) {
    return (
      <ContainerSpView
        spContainersList={spContainersQuery.data ?? []}
        allContainers={allContainers}
        suppliers={suppliers}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        isSpLoading={spContainersQuery.isLoading || isLoading}
        hasLoadedSources={hasLoadedSources}
        loadError={containerErrorState}
        setLocation={setLocation}
        formatDisplayDate={formatDisplayDate}
        canExportCosts={canExportCosts}
      />
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={isProperties ? "Containers" : "Container Tracking"}
        subtitle="Track containers and manage offloading"
      >
        <ContainerToolbar
          onExportExcel={voidAsync(importExport.exportToExcel)}
          onExportAllFull={voidAsync(importExport.exportAllContainersFull)}
          propertiesMode={isProperties}
          canImport={!isProperties || canUsePropertiesCapability("inventory", null, selectedCompany)}
          canExportFiltered={columnRulesReady}
        />
      </PageHeader>

      {containerErrorState}

      {/* Stats bar */}
      {!isLoading && allContainers.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
            <Package className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold" data-testid="text-total-containers">
              {allContainers.length.toLocaleString()}
            </span>
            <span className="text-xs text-muted-foreground">Containers</span>
          </div>
          {(() => {
            const otwCount = allContainers.filter((c) => c.status === "OTW").length;
            const arrivedCount = allContainers.filter((c) => c.status === "ARRIVED").length;
            const offloadedCount = allContainers.filter((c) => c.status === "OFFLOADED").length;
            return (
              <>
                {otwCount > 0 && (
                  <div className="flex items-center gap-2 bg-blue-500/10 rounded-lg px-3 py-2">
                    <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="text-sm font-semibold text-blue-700 dark:text-blue-300">{otwCount}</span>
                    <span className="text-xs text-muted-foreground">OTW</span>
                  </div>
                )}
                {arrivedCount > 0 && (
                  <div className="flex items-center gap-2 bg-warning-soft rounded-lg px-3 py-2">
                    <MapPin className="h-4 w-4 text-warning-soft-foreground" />
                    <span className="text-sm font-semibold text-warning-soft-foreground">{arrivedCount}</span>
                    <span className="text-xs text-muted-foreground">Arrived</span>
                  </div>
                )}
                {offloadedCount > 0 && (
                  <div className="flex items-center gap-2 bg-success-soft rounded-lg px-3 py-2">
                    <Check className="h-4 w-4 text-success-soft-foreground" />
                    <span className="text-sm font-semibold text-success-soft-foreground">{offloadedCount}</span>
                    <span className="text-xs text-muted-foreground">Offloaded</span>
                  </div>
                )}
              </>
            );
          })()}
          {!hideContainerCosts && (
            <div className="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
              <span className="text-sm font-semibold font-mono text-primary" data-testid="text-total-amount">
                {formatAmount(containers.reduce((sum, c) => sum + getContainerTotalCost(c), 0))}
              </span>
              <span className="text-xs text-muted-foreground">total container cost (incl. offloading)</span>
            </div>
          )}
        </div>
      )}

      <ContainerFilters
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        supplierFilter={supplierFilter}
        onSupplierFilterChange={setSupplierFilter}
        suppliers={suppliers}
        getSupplierName={getSupplierName}
        onClearFilters={voidAsync(clearFilters)}
        destinationFilter={destinationFilter}
        onDestinationFilterChange={setDestinationFilter}
        destinationNames={destinationNames}
      />

      {columnRulesReady && (
        <div className="space-y-1" aria-label="Container list column filters">
          <div className="hidden flex-wrap gap-1 sm:flex">
            {containerListFields.map((field) => listHeaders.render(field, "desktop"))}
          </div>
          <div className="flex flex-wrap gap-1 sm:hidden">
            {containerListFields.map((field) => listHeaders.render(field, "mobile"))}
          </div>
          {listHeaders.active && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="ms-1 text-xs text-muted-foreground">
                Showing {displayedContainers.length} of {containers.length} toolbar-matched containers. Summary cards
                retain their original scope.
              </span>
              <button type="button" className="text-xs underline" onClick={listHeaders.clear}>
                Clear column filters
              </button>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <LoadingState title="Loading containers…" />
      ) : (
        hasLoadedSources &&
        (!loadError || containers.length > 0) && (
          <ActiveContainersTable
            containers={displayedContainers}
            allContainers={allContainers}
            propertiesMode={isProperties}
            hideContainerCosts={hideContainerCosts}
            formatDisplayDate={formatDisplayDate}
            formatAmount={formatAmount}
            editingNumberId={numberEdit.editingNumberId}
            editingNumberValue={numberEdit.editingNumberValue}
            onEditNumberStart={
              canChangeExistingRecords
                ? (id, number) => {
                    numberEdit.setEditingNumberId(id);
                    numberEdit.setEditingNumberValue(number);
                  }
                : undefined
            }
            onEditNumberChange={numberEdit.setEditingNumberValue}
            onEditNumberSave={(id, containerNumber) =>
              numberEdit.editContainerNumberMutation.mutate({ id, containerNumber })
            }
            onEditNumberCancel={() => {
              numberEdit.setEditingNumberId(null);
              numberEdit.setEditingNumberValue("");
            }}
            isEditNumberPending={numberEdit.editContainerNumberMutation.isPending}
            getSupplierName={getSupplierName}
          />
        )
      )}

      <ContainerConfirmDialogs
        syncAllConfirmOpen={syncAll.syncAllConfirmOpen}
        onSyncAllConfirmOpenChange={syncAll.setSyncAllConfirmOpen}
        onSyncAllConfirm={() => syncAll.syncAllMutation.mutate()}
      />

      {/* Hidden file input for tracking import */}
      <input
        ref={importExport.fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={voidAsync(importExport.handleFileImport)}
      />
    </div>
  );
}
