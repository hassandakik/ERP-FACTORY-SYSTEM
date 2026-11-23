// Extracted from ./GITContainers.tsx
import { X } from "lucide-react";
import type { useGITContainersState } from "./useGITContainersState";

type GITContainersState = ReturnType<typeof useGITContainersState>;

/** The removable "active filter" chips shown under the Containers OTW toolbar. */
export function buildGITContainersFilterChips(
  state: Pick<
    GITContainersState,
    | "companyFilter"
    | "containerFilters"
    | "supplierFilters"
    | "transporterFilters"
    | "agentFilters"
    | "truckFilters"
    | "locationFilters"
    | "docsFilter"
    | "delayedFilter"
    | "freightFilter"
    | "etaFilter"
    | "notesFilter"
    | "sortOrder"
    | "setCompanyFilter"
    | "setContainerFilters"
    | "setSupplierFilters"
    | "setTransporterFilters"
    | "setAgentFilters"
    | "setTruckFilters"
    | "setLocationFilters"
    | "setDocsFilter"
    | "setDelayedFilter"
    | "setFreightFilter"
    | "setEtaFilter"
    | "setNotesFilter"
    | "setSortOrder"
  >
) {
  const {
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
    setCompanyFilter,
    setContainerFilters,
    setSupplierFilters,
    setTransporterFilters,
    setAgentFilters,
    setTruckFilters,
    setLocationFilters,
    setDocsFilter,
    setDelayedFilter,
    setFreightFilter,
    setEtaFilter,
    setNotesFilter,
    setSortOrder,
  } = state;

  const activeFilterChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (companyFilter !== "ALL")
    activeFilterChips.push({
      key: "company",
      label: `Company: ${companyFilter}`,
      clear: () => setCompanyFilter("ALL"),
    });
  const multiChip = (key: string, title: string, selected: string[], reset: () => void) => {
    if (selected.length)
      activeFilterChips.push({
        key,
        label: `${title}: ${selected.length === 1 ? selected[0] : `${selected.length} selected`}`,
        clear: reset,
      });
  };
  multiChip("container", "Container", containerFilters, () => setContainerFilters([]));
  multiChip("supplier", "Supplier", supplierFilters, () => setSupplierFilters([]));
  multiChip("transporter", "Transporter", transporterFilters, () => setTransporterFilters([]));
  multiChip("agent", "Agent", agentFilters, () => setAgentFilters([]));
  multiChip("truck", "Truck", truckFilters, () => setTruckFilters([]));
  multiChip("location", "Location", locationFilters, () => setLocationFilters([]));
  if (docsFilter !== "ALL")
    activeFilterChips.push({ key: "docs", label: `Docs: ${docsFilter}`, clear: () => setDocsFilter("ALL") });
  if (delayedFilter !== "ALL")
    activeFilterChips.push({
      key: "delayed",
      label: `Delayed: ${delayedFilter}`,
      clear: () => setDelayedFilter("ALL"),
    });
  if (freightFilter !== "ALL")
    activeFilterChips.push({
      key: "freight",
      label: `Freight: ${freightFilter}`,
      clear: () => setFreightFilter("ALL"),
    });
  if (etaFilter !== "ALL")
    activeFilterChips.push({ key: "eta", label: "ETA: Custom", clear: () => setEtaFilter("ALL") });
  if (notesFilter !== "ALL")
    activeFilterChips.push({ key: "notes", label: `Notes: ${notesFilter}`, clear: () => setNotesFilter("ALL") });
  if (sortOrder !== "DEFAULT")
    activeFilterChips.push({
      key: "sort",
      label: `Sort: ${sortOrder === "ETA_ASC" ? "Earliest ETA" : "Latest ETA"}`,
      clear: () => setSortOrder("DEFAULT"),
    });

  return activeFilterChips;
}

export function GITContainersActiveFilterChips({
  activeFilterChips,
  clearFilters,
  setShowFilters,
}: {
  activeFilterChips: ReturnType<typeof buildGITContainersFilterChips>;
  clearFilters: () => void;
  setShowFilters: GITContainersState["setShowFilters"];
}) {
  return (
    <div className="flex shrink-0 min-w-0 flex-wrap items-center gap-1.5" data-testid="otw-active-filter-chips">
      <span className="mr-1 text-xs text-muted-foreground">Active filters:</span>
      {activeFilterChips.slice(0, 5).map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.clear}
          aria-label={`Remove ${chip.label} filter`}
          data-testid={`otw-filter-chip-${chip.key}`}
          className="inline-flex max-w-[210px] items-center gap-1.5 rounded-full border border-violet-300/70 bg-violet-100/80 px-2.5 py-1 text-xs font-medium text-violet-800 transition-colors hover:bg-violet-200 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
        >
          <span className="truncate">{chip.label}</span>
          <X className="h-3 w-3 shrink-0" aria-hidden="true" />
        </button>
      ))}
      {activeFilterChips.length > 5 && (
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
        >
          +{activeFilterChips.length - 5} more
        </button>
      )}
      <button
        type="button"
        onClick={clearFilters}
        className="ml-1 px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        data-testid="otw-clear-all-chips"
      >
        Clear all
      </button>
    </div>
  );
}
