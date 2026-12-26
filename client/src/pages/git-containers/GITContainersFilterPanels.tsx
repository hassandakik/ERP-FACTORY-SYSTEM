// Extracted from ./GITContainers.tsx
import { ErpFilterSheet } from "@/components/ui/erp-mobile-filters";
import { FilterBar } from "./FilterBar";
import type { useGITContainersState } from "./useGITContainersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

type GITContainersState = ReturnType<typeof useGITContainersState>;

/** The filter bar: inline panel on wide layouts, bottom sheet on phones. */
type FilterPanelsProps = {
  state: Pick<
    GITContainersState,
    | "agentFilters"
    | "agents"
    | "allEtaDates"
    | "companies"
    | "companyFilter"
    | "containerFilters"
    | "containerNumbers"
    | "delayedFilter"
    | "docsFilter"
    | "etaFilter"
    | "freightFilter"
    | "hasContainersWithNoEta"
    | "isPhoneLayout"
    | "locationFilters"
    | "locations"
    | "notesFilter"
    | "setAgentFilters"
    | "setCompanyFilter"
    | "setContainerFilters"
    | "setDelayedFilter"
    | "setDocsFilter"
    | "setEtaFilter"
    | "setFreightFilter"
    | "setLocationFilters"
    | "setNotesFilter"
    | "setShowFilters"
    | "setSortOrder"
    | "setSupplierFilters"
    | "setTransporterFilters"
    | "setTruckFilters"
    | "showFilters"
    | "sortOrder"
    | "supplierFilters"
    | "suppliers"
    | "transporterFilters"
    | "transporters"
    | "truckFilters"
    | "trucks"
  >;
  gitFilterCount: number;
  clearFilters: () => void;
};

export function GITContainersFilterPanels({ state, gitFilterCount, clearFilters }: FilterPanelsProps) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const {
    agentFilters,
    agents,
    allEtaDates,
    companies,
    companyFilter,
    containerFilters,
    containerNumbers,
    delayedFilter,
    docsFilter,
    etaFilter,
    freightFilter,
    hasContainersWithNoEta,
    isPhoneLayout,
    locationFilters,
    locations,
    notesFilter,
    setAgentFilters,
    setCompanyFilter,
    setContainerFilters,
    setDelayedFilter,
    setDocsFilter,
    setEtaFilter,
    setFreightFilter,
    setLocationFilters,
    setNotesFilter,
    setShowFilters,
    setSortOrder,
    setSupplierFilters,
    setTransporterFilters,
    setTruckFilters,
    showFilters,
    sortOrder,
    supplierFilters,
    suppliers,
    transporterFilters,
    transporters,
    truckFilters,
    trucks,
  } = state;

  return (
    <>
      {!isPhoneLayout && (
        <FilterBar
          showFilters={showFilters}
          onApply={() => setShowFilters(false)}
          companyFilter={companyFilter}
          setCompanyFilter={setCompanyFilter}
          companies={companies}
          containerNumbers={containerNumbers}
          containerFilters={containerFilters}
          setContainerFilters={setContainerFilters}
          suppliers={suppliers}
          supplierFilters={supplierFilters}
          setSupplierFilters={setSupplierFilters}
          transporters={transporters}
          transporterFilters={transporterFilters}
          setTransporterFilters={setTransporterFilters}
          agents={agents}
          agentFilters={agentFilters}
          setAgentFilters={setAgentFilters}
          trucks={trucks}
          truckFilters={truckFilters}
          setTruckFilters={setTruckFilters}
          locations={locations}
          locationFilters={locationFilters}
          setLocationFilters={setLocationFilters}
          docsFilter={docsFilter}
          setDocsFilter={setDocsFilter}
          delayedFilter={delayedFilter}
          setDelayedFilter={setDelayedFilter}
          freightFilter={freightFilter}
          setFreightFilter={setFreightFilter}
          etaFilter={etaFilter}
          setEtaFilter={setEtaFilter}
          allEtaDates={allEtaDates}
          hasContainersWithNoEta={hasContainersWithNoEta}
          notesFilter={notesFilter}
          setNotesFilter={setNotesFilter}
          sortOrder={sortOrder}
          setSortOrder={setSortOrder}
          clearFilters={clearFilters}
        />
      )}
      {isPhoneLayout && (
        <ErpFilterSheet
          open={showFilters}
          onOpenChange={setShowFilters}
          label={t("git-containers.containerFilters")}
          onClear={clearFilters}
          canClear={gitFilterCount > 0}
          data-testid="otw-filters"
        >
          <FilterBar
            showFilters
            variant="sheet"
            companyFilter={companyFilter}
            setCompanyFilter={setCompanyFilter}
            companies={companies}
            containerNumbers={containerNumbers}
            containerFilters={containerFilters}
            setContainerFilters={setContainerFilters}
            suppliers={suppliers}
            supplierFilters={supplierFilters}
            setSupplierFilters={setSupplierFilters}
            transporters={transporters}
            transporterFilters={transporterFilters}
            setTransporterFilters={setTransporterFilters}
            agents={agents}
            agentFilters={agentFilters}
            setAgentFilters={setAgentFilters}
            trucks={trucks}
            truckFilters={truckFilters}
            setTruckFilters={setTruckFilters}
            locations={locations}
            locationFilters={locationFilters}
            setLocationFilters={setLocationFilters}
            docsFilter={docsFilter}
            setDocsFilter={setDocsFilter}
            delayedFilter={delayedFilter}
            setDelayedFilter={setDelayedFilter}
            freightFilter={freightFilter}
            setFreightFilter={setFreightFilter}
            etaFilter={etaFilter}
            setEtaFilter={setEtaFilter}
            allEtaDates={allEtaDates}
            hasContainersWithNoEta={hasContainersWithNoEta}
            notesFilter={notesFilter}
            setNotesFilter={setNotesFilter}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            clearFilters={clearFilters}
          />
        </ErpFilterSheet>
      )}
    </>
  );
}
