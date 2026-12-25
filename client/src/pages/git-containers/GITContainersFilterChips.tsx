// Extracted from ./GITContainers.tsx
import { X } from "lucide-react";
import type { useGITContainersState } from "./useGITContainersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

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
  const { t, tNode } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex shrink-0 min-w-0 flex-wrap items-center gap-1.5" data-testid="otw-active-filter-chips">
      <span className="me-1 text-xs text-muted-foreground">{t("git-containers.activeFilters")}</span>
      {activeFilterChips.slice(0, 5).map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.clear}
          aria-label={t("git-containers.removeFilter", { label: String(chip.label) })}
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
          {tNode("git-containers.more", { value: activeFilterChips.length - 5 })}
        </button>
      )}
      <button
        type="button"
        onClick={clearFilters}
        className="ms-1 px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        data-testid="otw-clear-all-chips"
      >
        {t("git-containers.clearAll")}
      </button>
    </div>
  );
}
