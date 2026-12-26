import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { SlidersHorizontal, X } from "lucide-react";
import { MultiFilterSelect, withDivider } from "./MultiFilterSelect";
import { EtaDateFilter } from "./EtaDateFilter";
import { cn } from "@/lib/utils";
import { Col, countGitContainerFilters, type FilterBarProps } from "./FilterBarParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";
export { countGitContainerFilters } from "./FilterBarParts";

/** All, missing or received documents. */
function ReceivedFilterOptions() {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <SelectContent>
      <SelectItem value="ALL">{t("git-containers.all")}</SelectItem>
      <SelectItem value="MISSING">{t("git-containers.missing")}</SelectItem>
      <SelectItem value="RECEIVED">{t("git-containers.received")}</SelectItem>
    </SelectContent>
  );
}

export function FilterBar({
  showFilters,
  variant = "panel",
  companyFilter,
  setCompanyFilter,
  companies,
  containerNumbers,
  containerFilters,
  setContainerFilters,
  suppliers,
  supplierFilters,
  setSupplierFilters,
  transporters,
  transporterFilters,
  setTransporterFilters,
  agents,
  agentFilters,
  setAgentFilters,
  trucks,
  truckFilters,
  setTruckFilters,
  locations,
  locationFilters,
  setLocationFilters,
  docsFilter,
  setDocsFilter,
  delayedFilter,
  setDelayedFilter,
  freightFilter,
  setFreightFilter,
  etaFilter,
  setEtaFilter,
  allEtaDates,
  hasContainersWithNoEta,
  notesFilter,
  setNotesFilter,
  sortOrder,
  setSortOrder,
  clearFilters,
  onApply,
}: FilterBarProps) {
  const { t, tNode } = useModuleTranslation(gitContainersCatalog);
  const inSheet = variant === "sheet";
  if (!showFilters && !inSheet) return null;

  const activeCount = countGitContainerFilters({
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
  const sx = inSheet ? "h-11 text-sm w-full" : "h-9 text-sm w-full";

  return (
    <>
      <section
        aria-label={t("git-containers.advancedContainer")}
        id="otw-filter-panel"
        data-testid="otw-advanced-filter-panel"
        className={cn(
          "min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card text-card-foreground shadow-sm",
          "dark:border-violet-400/20 dark:bg-slate-900  ",
          inSheet && "border-0 shadow-none rounded-none bg-transparent dark:bg-none"
        )}
      >
        {!inSheet && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
            <AdvancedFiltersSection />
            <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300">
              {tNode("git-containers.active", { activeCount })}
            </span>
          </div>
        )}
        <div className={cn("min-w-0", inSheet ? "py-1" : "p-4 sm:p-5")}>
          <div
            className={cn(
              "grid min-w-0 gap-x-4 gap-y-4",
              inSheet ? "grid-cols-1 min-[420px]:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            )}
          >
            <Col label={t("git-containers.company")} className="w-full">
              <Select value={companyFilter} onValueChange={setCompanyFilter}>
                <SelectTrigger
                  aria-label={t("git-containers.company")}
                  className={sx}
                  data-testid="select-filter-company"
                >
                  <SelectValue placeholder={t("git-containers.all")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("git-containers.allCompanies")}</SelectItem>
                  {companies.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Col>
            <Col label={t("git-containers.container")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.container")}
                allLabel={t("git-containers.allContainers")}
                options={containerNumbers.map((n) => ({ label: n, value: n }))}
                selected={containerFilters}
                onChange={setContainerFilters}
                testId="multi-filter-container"
                searchable
              />
            </Col>
            <Col label={t("git-containers.supplier")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.supplier")}
                allLabel={t("git-containers.allSuppliers")}
                options={suppliers.map((s) => ({ label: s, value: s }))}
                selected={supplierFilters}
                onChange={setSupplierFilters}
                testId="multi-filter-supplier"
              />
            </Col>
            <Col label={t("git-containers.transporter")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.transporter")}
                allLabel={t("git-containers.allTransporters")}
                options={withDivider(
                  [{ label: t("git-containers.noTransporter"), value: "NO_TRANSPORTER" }],
                  transporters
                )}
                selected={transporterFilters}
                onChange={setTransporterFilters}
                testId="multi-filter-transporter"
              />
            </Col>
            <Col label={t("git-containers.agent")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.agent")}
                allLabel={t("git-containers.allAgents")}
                options={withDivider([{ label: t("git-containers.noAgent"), value: "NO_AGENT" }], agents)}
                selected={agentFilters}
                onChange={setAgentFilters}
                testId="multi-filter-agent"
              />
            </Col>
            <Col label={t("git-containers.truck")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.truck")}
                allLabel={t("git-containers.allTrucks")}
                options={withDivider(
                  [
                    { label: t("git-containers.withTruck"), value: "HAS_TRUCK" },
                    { label: t("git-containers.noTruck"), value: "NO_TRUCK" },
                  ],
                  trucks
                )}
                selected={truckFilters}
                onChange={setTruckFilters}
                testId="multi-filter-truck"
              />
            </Col>
            <Col label={t("git-containers.location")} className="w-full">
              <MultiFilterSelect
                label={t("git-containers.location")}
                allLabel={t("git-containers.allLocations")}
                options={withDivider(
                  [
                    { label: t("git-containers.withLocation"), value: "HAS_LOCATION" },
                    { label: t("git-containers.noLocation"), value: "NO_LOCATION" },
                  ],
                  locations
                )}
                selected={locationFilters}
                onChange={setLocationFilters}
                testId="multi-filter-location"
              />
            </Col>
            <Col label={t("git-containers.docs")} className="w-full">
              <Select value={docsFilter} onValueChange={setDocsFilter}>
                <SelectTrigger aria-label={t("git-containers.docs")} className={sx} data-testid="select-filter-docs">
                  <SelectValue placeholder={t("git-containers.all")} />
                </SelectTrigger>
                <ReceivedFilterOptions />
              </Select>
            </Col>
            <Col label={t("git-containers.delayed")} className="w-full">
              <Select value={delayedFilter} onValueChange={setDelayedFilter}>
                <SelectTrigger
                  aria-label={t("git-containers.delayed")}
                  className={sx}
                  data-testid="select-filter-delayed"
                >
                  <SelectValue placeholder={t("git-containers.all")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("git-containers.all")}</SelectItem>
                  <SelectItem value="YES">{t("git-containers.etaPassed")}</SelectItem>
                  <SelectItem value="OVERDUE">{t("git-containers.offloadOverdue")}</SelectItem>
                  <SelectItem value="NO">{t("git-containers.notDelayed")}</SelectItem>
                </SelectContent>
              </Select>
            </Col>
            <Col label={t("git-containers.freight")} className="w-full">
              <Select value={freightFilter} onValueChange={setFreightFilter}>
                <SelectTrigger
                  aria-label={t("git-containers.freight")}
                  className={sx}
                  data-testid="select-filter-freight"
                >
                  <SelectValue placeholder={t("git-containers.all")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("git-containers.all")}</SelectItem>
                  <SelectItem value="HAS_FREIGHT">{t("git-containers.paid")}</SelectItem>
                  <SelectItem value="NO_FREIGHT">{t("git-containers.unpaid")}</SelectItem>
                </SelectContent>
              </Select>
            </Col>
            <Col label="ETA" className="w-full">
              <EtaDateFilter
                value={etaFilter}
                onChange={setEtaFilter}
                allEtaDates={allEtaDates}
                hasContainersWithNoEta={hasContainersWithNoEta}
                testId="select-filter-eta"
              />
            </Col>
            <Col label={t("git-containers.notes")} className="w-full">
              <Select value={notesFilter} onValueChange={setNotesFilter}>
                <SelectTrigger aria-label={t("git-containers.notes")} className={sx} data-testid="select-filter-notes">
                  <SelectValue placeholder={t("git-containers.all")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("git-containers.all")}</SelectItem>
                  <SelectItem value="WITH">{t("git-containers.withNotes")}</SelectItem>
                  <SelectItem value="WITHOUT">{t("git-containers.noNotes")}</SelectItem>
                </SelectContent>
              </Select>
            </Col>
            <Col label={t("git-containers.sort")} className="w-full">
              <Select value={sortOrder} onValueChange={setSortOrder}>
                <SelectTrigger aria-label={t("git-containers.sort")} className={sx} data-testid="select-filter-sort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DEFAULT">{t("git-containers.defaultCompanyShop")}</SelectItem>
                  <SelectItem value="ETA_ASC">{t("git-containers.etaEarliestFirst")}</SelectItem>
                  <SelectItem value="ETA_DESC">{t("git-containers.etaLatestFirst")}</SelectItem>
                </SelectContent>
              </Select>
            </Col>
          </div>
        </div>
        {!inSheet && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-3">
            <span className="text-xs text-muted-foreground">{t("git-containers.changesUpdateTable")}</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={activeCount === 0 && sortOrder === "DEFAULT"}
                onClick={clearFilters}
                data-testid="button-reset-filters"
              >
                <X className="me-1 h-3.5 w-3.5" /> {t("git-containers.clearAll")}
              </Button>
              {onApply && <DoneButton onApply={onApply} />}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function AdvancedFiltersSection() {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-300">
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
      </span>
      <div>
        <h2 className="text-sm font-semibold">{t("git-containers.advancedFilters")}</h2>
        <p className="text-xs text-muted-foreground">{t("git-containers.allFiltersOrganized")}</p>
      </div>
    </div>
  );
}

function DoneButton({ onApply }: { onApply: FilterBarProps["onApply"] }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <Button
      type="button"
      size="sm"
      className="bg-violet-600 text-white hover:bg-violet-700"
      onClick={onApply}
      data-testid="otw-filters-apply"
    >
      {t("git-containers.done")}
    </Button>
  );
}
