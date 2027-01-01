import { PhoneFilterMenus } from "@/components/ui/phone-filter-row";
import { Upload, Download, ChevronDown, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { workerRosterFields } from "./useFactoryWorkersColumnMenus";
import { downloadFromUrl } from "@/lib/exportFile";
import { Table } from "@/components/ui/table";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TabsContent } from "@/components/ui/tabs";
import { PeopleFilterButton, PeopleFilterChips, PeopleKpiCards, PeopleRosterToolbar } from "../people/PeopleRoster";
import { useFactoryWorkersRosterPanelState, type FactoryWorkersModelProps } from "./useFactoryWorkersRosterPanelState";
import {
  FactoryWorkersRosterPanelTableBodySection,
  FactoryWorkersRosterPanelTableHeaderSection,
} from "./FactoryWorkersRosterPanelTableBodySection";
import { FactoryWorkersRosterPanelSection } from "./FactoryWorkersRosterPanelSection";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

type RosterActionsMenuProps = Pick<
  ReturnType<typeof useFactoryWorkersRosterPanelState>,
  "showCategories" | "onOpenCategories" | "toast" | "canChangeExistingRecords" | "fileInputRef" | "importLoading"
>;

export function FactoryWorkersRosterPanel(props: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
    activeFilterCount,
    advanceFilter,
    amountDue,
    canChangeExistingRecords,
    canCreate,
    clearAllFilters,
    columnMenus,
    rosterRowNumbers,
    docCounts,
    exportPdf,
    fileInputRef,
    filterChips,
    filteredWorkers,
    filtersOpen,
    handleExportSalaries,
    handleImportFile,
    importLoading,
    isLoading,
    kpiCards,
    locationFilter,
    nationalityFilter,
    onOpenCategories,
    openEdit,
    openEndContract,
    pdfBusy,
    positionFilter,
    reactivateMutation,
    resetForm,
    salaryRangeFilter,
    salaryTypeFilter,
    searchQuery,
    setAdvanceFilter,
    setCreateOpen,
    setFiltersOpen,
    setLocation,
    setLocationFilter,
    setNationalityFilter,
    setPositionFilter,
    setSalaryRangeFilter,
    setSalaryTypeFilter,
    setSearchQuery,
    setStatusFilter,
    setTransportFilter,
    showCategories,
    statusFilter,
    toast,
    transportFilter,
    uniqueLocations,
    uniqueNationalities,
    uniquePositions,
    uniqueSalaryTypes,
  } = useFactoryWorkersRosterPanelState(props);
  const isPhone = useErpPhoneLayout();

  return (
    <>
      <TabsContent value="workers" className="mt-4 space-y-5">
        {/* Presentation only: amounts and eligibility remain calculated by the existing model. */}
        <PeopleKpiCards cards={kpiCards} loading={isLoading} data-testid="worker-kpi-cards" />

        <PeopleRosterToolbar
          searchPlaceholder={t("factory-staff.searchByNameCode")}
          search={searchQuery}
          onSearchChange={setSearchQuery}
          status={statusFilter}
          onStatusChange={setStatusFilter}
          exportOptions={[
            {
              id: "excel",
              label: t("factory-staff.excel"),
              kind: "excel",
              onSelect: handleExportSalaries,
              disabled: !filteredWorkers.length,
              testId: "button-export-salaries",
            },
            {
              id: "pdf",
              label: "PDF",
              kind: "pdf",
              onSelect: exportPdf,
              disabled: !filteredWorkers.length,
              testId: "button-export-workers-pdf",
            },
          ]}
          exportBusy={pdfBusy}
          addLabel={factoryStaffText("factory-staff.addWorker")}
          onAdd={
            canCreate("POST", API.factory.workers.path)
              ? () => {
                  resetForm();
                  setCreateOpen(true);
                }
              : undefined
          }
          searchTestId="input-search"
          statusTestId="select-status-filter"
          addTestId="button-add-worker"
        >
          <PeopleFilterButton
            open={filtersOpen}
            onToggle={() => setFiltersOpen((open) => !open)}
            activeCount={activeFilterCount}
            onClear={clearAllFilters}
          />
          <input ref={fileInputRef} type="file" accept=".xlsx,.csv" hidden onChange={voidAsync(handleImportFile)} />
          <WorkerRosterActionsMenu
            showCategories={showCategories}
            onOpenCategories={onOpenCategories}
            toast={toast}
            canChangeExistingRecords={canChangeExistingRecords}
            fileInputRef={fileInputRef}
            importLoading={importLoading}
          />
        </PeopleRosterToolbar>

        {filtersOpen && (
          <FactoryWorkersRosterPanelSection
            advanceFilter={advanceFilter}
            locationFilter={locationFilter}
            nationalityFilter={nationalityFilter}
            positionFilter={positionFilter}
            salaryRangeFilter={salaryRangeFilter}
            salaryTypeFilter={salaryTypeFilter}
            setAdvanceFilter={setAdvanceFilter}
            setLocationFilter={setLocationFilter}
            setNationalityFilter={setNationalityFilter}
            setPositionFilter={setPositionFilter}
            setSalaryRangeFilter={setSalaryRangeFilter}
            setSalaryTypeFilter={setSalaryTypeFilter}
            setTransportFilter={setTransportFilter}
            transportFilter={transportFilter}
            uniqueLocations={uniqueLocations}
            uniqueNationalities={uniqueNationalities}
            uniquePositions={uniquePositions}
            uniqueSalaryTypes={uniqueSalaryTypes}
          />
        )}

        <PeopleFilterChips chips={filterChips} resultCount={filteredWorkers.length} />

        {(isPhone || columnMenus.active) && (
          <WorkerColumnFiltersSection isPhone={isPhone} columnMenus={columnMenus} filteredWorkers={filteredWorkers} />
        )}

        {/* Table */}
        <div
          data-horizontal-scroll="true"
          className="overflow-x-auto rounded-xl border border-border/70 bg-card/70 shadow-sm"
        >
          {/* min-w keeps the eight columns readable on tablets: the outer div scrolls sideways
              instead of table-fixed squeezing every header into one another. Phone cards reset it. */}
          <Table mobileLayout="cards" wrapperClassName="overflow-visible" className="w-full min-w-[76rem] table-fixed">
            <FactoryWorkersRosterPanelTableHeaderSection columnMenus={columnMenus} isPhone={isPhone} />
            <FactoryWorkersRosterPanelTableBodySection
              amountDue={amountDue}
              canChangeExistingRecords={canChangeExistingRecords}
              docCounts={docCounts}
              filteredWorkers={filteredWorkers}
              rosterRowNumbers={rosterRowNumbers}
              columnMenus={columnMenus}
              isLoading={isLoading}
              openEdit={openEdit}
              openEndContract={openEndContract}
              reactivateMutation={reactivateMutation}
              searchQuery={searchQuery}
              setLocation={setLocation}
              statusFilter={statusFilter}
            />
          </Table>
        </div>
      </TabsContent>
    </>
  );
}

function WorkerColumnFiltersSection({
  isPhone,
  columnMenus,
  filteredWorkers,
}: {
  isPhone: ReturnType<typeof useErpPhoneLayout>;
  columnMenus: ReturnType<typeof useFactoryWorkersRosterPanelState>["columnMenus"];
  filteredWorkers: ReturnType<typeof useFactoryWorkersRosterPanelState>["filteredWorkers"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-wrap items-center gap-1" aria-label={t("factory-staff.workerColumnFilters")}>
      {isPhone && (
        <PhoneFilterMenus>
          {workerRosterFields.map((field) => (
            <span key={field}>{columnMenus.render(field, "mobile")}</span>
          ))}
        </PhoneFilterMenus>
      )}
      {columnMenus.active && (
        <>
          <span className="text-xs text-muted-foreground">
            {tNode("factory-staff.matchingWorkers", { count: filteredWorkers.length })}
          </span>
          <Button variant="ghost" size="sm" onClick={columnMenus.clear}>
            {t("factory-staff.clearColumnFilters")}
          </Button>
        </>
      )}
    </div>
  );
}

function WorkerRosterActionsMenu({
  showCategories,
  onOpenCategories,
  toast,
  canChangeExistingRecords,
  fileInputRef,
  importLoading,
}: RosterActionsMenuProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" data-testid="button-actions-menu">
          {t("factory-staff.actions")} <ChevronDown className="ms-2 h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {showCategories && onOpenCategories && (
          <DropdownMenuItem onClick={onOpenCategories} data-testid="button-open-worker-categories">
            <Layers className="h-4 w-4" />
            {t("factory-staff.categories")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={voidAsync(async () => {
            try {
              await downloadFromUrl("/api/factory/workers/template.xlsx", { fileName: "workers-template.xlsx" });
            } catch (error) {
              toast({
                title: t("factory-staff.exportFailed"),
                description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
                variant: "destructive",
              });
            }
          })}
          data-testid="button-download-template"
        >
          <Download className="h-4 w-4" />
          {t("factory-staff.template")}
        </DropdownMenuItem>
        {canChangeExistingRecords && (
          <DropdownMenuItem
            onClick={() => fileInputRef.current?.click()}
            disabled={importLoading}
            data-testid="button-import-workers"
          >
            <Upload className="h-4 w-4" />
            {importLoading ? t("factory-staff.importing") : t("factory-staff.importExcel")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
