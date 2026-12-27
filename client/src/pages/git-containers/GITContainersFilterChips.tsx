// Extracted from ./GITContainers.tsx
import { X } from "lucide-react";
import { gitCardLabel } from "./GITContainersSummaryCards";
import type { useGITContainersState } from "./useGITContainersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog, gitContainersText } from "@/i18n/catalog/git-containers";

type GITContainersState = ReturnType<typeof useGITContainersState>;

type FilterChipsState = Pick<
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
  | "cardFilter"
  | "setCardFilter"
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
>;

/** The removable "active filter" chips shown under the Containers OTW toolbar. */
export function buildGITContainersFilterChips(state: FilterChipsState) {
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

  const { cardFilter, setCardFilter } = state;
  const activeFilterChips: Array<{ key: string; label: string; clear: () => void }> = [];
  const addChip = (active: boolean, key: string, label: string, clear: () => void) => {
    if (active) activeFilterChips.push({ key, label, clear });
  };
  if (cardFilter)
    activeFilterChips.push({ key: "card", label: gitCardLabel(cardFilter), clear: () => setCardFilter(null) });
  addChip(
    companyFilter !== "ALL",
    "company",
    gitContainersText("git-containers.company2", { companyFilter: String(companyFilter) }),
    () => setCompanyFilter("ALL")
  );
  const multiChip = (key: string, title: string, selected: string[], reset: () => void) =>
    addChip(
      selected.length > 0,
      key,
      selected.length === 1
        ? `${title}: ${selected[0]}`
        : gitContainersText("git-containers.selectedCount", { title, count: selected.length }),
      reset
    );
  multiChip("container", gitContainersText("git-containers.container2"), containerFilters, () =>
    setContainerFilters([])
  );
  multiChip("supplier", gitContainersText("git-containers.supplier"), supplierFilters, () => setSupplierFilters([]));
  multiChip("transporter", gitContainersText("git-containers.transporter"), transporterFilters, () =>
    setTransporterFilters([])
  );
  multiChip("agent", gitContainersText("git-containers.agent"), agentFilters, () => setAgentFilters([]));
  multiChip("truck", gitContainersText("git-containers.truck"), truckFilters, () => setTruckFilters([]));
  multiChip("location", gitContainersText("git-containers.location"), locationFilters, () => setLocationFilters([]));
  addChip(
    docsFilter !== "ALL",
    "docs",
    gitContainersText("git-containers.docs2", { docsFilter: String(docsFilter) }),
    () => setDocsFilter("ALL")
  );
  addChip(
    delayedFilter !== "ALL",
    "delayed",
    gitContainersText("git-containers.delayed2", { delayedFilter: String(delayedFilter) }),
    () => setDelayedFilter("ALL")
  );
  addChip(
    freightFilter !== "ALL",
    "freight",
    gitContainersText("git-containers.freight2", { freightFilter: String(freightFilter) }),
    () => setFreightFilter("ALL")
  );
  addChip(etaFilter !== "ALL", "eta", gitContainersText("git-containers.etaCustom"), () => setEtaFilter("ALL"));
  addChip(
    notesFilter !== "ALL",
    "notes",
    gitContainersText("git-containers.notes2", { notesFilter: String(notesFilter) }),
    () => setNotesFilter("ALL")
  );
  addChip(
    sortOrder !== "DEFAULT",
    "sort",
    gitContainersText("git-containers.sort2", {
      value: String(
        sortOrder === "ETA_ASC"
          ? gitContainersText("git-containers.earliestEta")
          : gitContainersText("git-containers.latestEta")
      ),
    }),
    () => setSortOrder("DEFAULT")
  );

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
