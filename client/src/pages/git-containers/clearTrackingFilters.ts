import { useGITContainersState } from "./useGITContainersState";

export function clearTrackingFilters(state: ReturnType<typeof useGITContainersState>) {
  state.setCompanyFilter("ALL");
  state.setContainerFilters([]);
  state.setSupplierFilters([]);
  state.setTransporterFilters([]);
  state.setAgentFilters([]);
  state.setTruckFilters([]);
  state.setLocationFilters([]);
  state.setDocsFilter("ALL");
  state.setDelayedFilter("ALL");
  state.setFreightFilter("ALL");
  state.setEtaFilter("ALL");
  state.setNotesFilter("ALL");
  state.setSortOrder("DEFAULT");
  state.setSearch("");
  state.setHeaderFilterQuery(null);
}
