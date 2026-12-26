import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Radio, Loader2, Ship, Truck, Filter, ChevronDown, Upload, RefreshCcw, CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OtwTrackingTabProps } from "../factoryotwtrackingtab/types";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { SearchField } from "@/components/ui/search-field";
import { useFactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { FactoryOtwTrackingTable } from "./FactoryOtwTrackingTable";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";
import { OtwTrackingSummary } from "./OtwTrackingSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
const IMPORT_INPUT = {
  id: "otw-import-input",
  get "aria-label"() {
    return factoryProductionText("factory-production.chooseFile");
  },
  type: "file",
  accept: ".csv,.txt",
} as const;

export default function FactoryOtwTrackingTab({ onEdit }: OtwTrackingTabProps = {}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const m = useFactoryOtwTrackingTabModel();

  if (m.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 w-36 rounded-lg border bg-muted animate-pulse" />
          ))}
        </div>
        <div className="h-48 rounded-lg border bg-muted animate-pulse" />
      </div>
    );
  }
  if (m.otwContainers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
        <Radio className="h-12 w-12 opacity-20" />
        <p className="text-sm">{t("factory-production.noContainersCurrentlyOn")}</p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-6">
      <OtwTrackingSection />

      <OtwTrackingSummary m={m} />

      <section
        aria-label={t("factory-production.otwSearchAndFilters")}
        className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField
            value={m.search}
            onValueChange={m.setSearch}
            placeholder={t("factory-production.searchContainerOrSupplier")}
            wrapperClassName="min-w-[210px] flex-[2_1_320px]"
            className="h-10 rounded-xl bg-background/80"
            data-testid="input-otw-search"
          />
          <div className="min-w-[150px] flex-[1_1_155px]">
            <Select value={m.supplierFilter} onValueChange={m.setSupplierFilter}>
              <SelectTrigger
                className="h-10 rounded-xl"
                aria-label={t("factory-production.supplier")}
                data-testid="select-supplier-filter"
              >
                <SelectValue placeholder={t("factory-production.allSuppliers")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("factory-production.allSuppliers")}</SelectItem>
                {m.suppliers.map(([key, name]) => (
                  <SelectItem key={key} value={key}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-[130px] flex-[1_1_135px]">
            <Select value={m.delayedFilter} onValueChange={m.setDelayedFilter}>
              <SelectTrigger
                className="h-10 rounded-xl"
                aria-label={t("factory-production.status")}
                data-testid="select-delayed-filter"
              >
                <SelectValue placeholder={t("factory-production.allStatuses")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("factory-production.allStatuses")}</SelectItem>
                <SelectItem value="on_time">{t("factory-production.onTime")}</SelectItem>
                <SelectItem value="delayed">{t("factory-production.delayed")}</SelectItem>
                <SelectItem value="overdue">{t("factory-production.overdue")}</SelectItem>
                <SelectItem value="eta_missing">{t("factory-production.etaMissing")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-[135px] flex-[1_1_145px]">
            <Select value={m.sortOrder} onValueChange={m.setSortOrder}>
              <SelectTrigger
                className="h-10 rounded-xl"
                aria-label={t("factory-production.sort")}
                data-testid="select-sort-order"
              >
                <CalendarDays className="me-1 h-4 w-4 shrink-0 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEFAULT">{t("factory-production.defaultOrder")}</SelectItem>
                <SelectItem value="ETA_ASC">{t("factory-production.earliestEta")}</SelectItem>
                <SelectItem value="ETA_DESC">{t("factory-production.latestEta")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            className="h-10 rounded-xl"
            onClick={() => m.setShowFilters((v) => !v)}
            aria-expanded={m.showFilters}
            data-testid="button-otw-filters"
          >
            <Filter className="me-1.5 h-4 w-4" /> {t("factory-production.filters")}
            {m.activeFilterCount > 0 && (
              <span className="ms-1.5 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] leading-none text-white">
                {m.activeFilterCount}
              </span>
            )}
            <ChevronDown className={cn("ms-1.5 h-3.5 w-3.5 transition-transform", m.showFilters && "rotate-180")} />
          </Button>
          <Button
            variant="ghost"
            className="h-10 rounded-xl"
            onClick={m.clearFilters}
            data-testid="button-clear-filters"
          >
            <RefreshCcw className="me-1.5 h-4 w-4" /> {t("factory-production.reset")}
          </Button>
        </div>
        {m.showFilters && (
          <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-border/60 bg-muted/20 p-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t("factory-production.freight")}</p>
              <Select value={m.freightFilter} onValueChange={m.setFreightFilter}>
                <SelectTrigger
                  className="h-9"
                  aria-label={t("factory-production.freight")}
                  data-testid="select-freight-filter"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("factory-production.allFreight")}</SelectItem>
                  <SelectItem value="has_freight">{t("factory-production.hasFreight")}</SelectItem>
                  <SelectItem value="no_freight">{t("factory-production.noFreight")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t("factory-production.weight")}</p>
              <Select value={m.weightFilter} onValueChange={m.setWeightFilter}>
                <SelectTrigger
                  className="h-9"
                  aria-label={t("factory-production.weight")}
                  data-testid="select-weight-filter"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("factory-production.allWeights")}</SelectItem>
                  <SelectItem value="has_weight">{t("factory-production.hasWeight")}</SelectItem>
                  <SelectItem value="no_weight">{t("factory-production.noWeight")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t("factory-production.documents")}</p>
              <Select value={m.docsFilter} onValueChange={m.setDocsFilter}>
                <SelectTrigger
                  className="h-9"
                  aria-label={t("factory-production.documents")}
                  data-testid="select-docs-filter"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("factory-production.allDocuments")}</SelectItem>
                  <SelectItem value="received">{t("factory-production.docsReceived")}</SelectItem>
                  <SelectItem value="not_received">{t("factory-production.docsPending")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hasRolePermission(m.currentUser?.role, "system.developer") && (
              <div className="flex flex-wrap gap-2 sm:col-span-3">
                <ExportButton
                  kind="csv"
                  className="h-9"
                  onClick={m.exportCsv}
                  disabled={m.filtered.length === 0}
                  data-testid="button-export-csv"
                />
                {m.canImport && (
                  <>
                    <Button
                      variant="outline"
                      className="h-9"
                      disabled={m.importing}
                      title={t("factory-production.importCsvToBulk")}
                      data-testid="button-import-csv"
                      onClick={() => document.getElementById("otw-import-input")?.click()}
                    >
                      {m.importing ? (
                        <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="me-1.5 h-4 w-4" />
                      )}{" "}
                      {t("factory-production.importCsv")}
                    </Button>
                    <input {...IMPORT_INPUT} className="hidden" onChange={voidAsync(m.handleImportFile)} />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <FactoryOtwTrackingTable m={m} onEdit={onEdit} />
    </div>
  );
}

function OtwTrackingSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <header className="relative isolate overflow-hidden rounded-2xl border border-blue-200/50 bg-slate-50 p-5 shadow-sm dark:border-blue-400/15 dark:bg-[hsl(var(--factory-hue)_58%_11%)] sm:p-6">
      <div className="pointer-events-none absolute -end-12 -top-12 h-52 w-72 rounded-full bg-blue-500/15 blur-3xl" />
      <Ship
        className="pointer-events-none absolute -bottom-4 end-10 hidden h-36 w-36 text-blue-500/10 lg:block"
        strokeWidth={1}
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/15 shadow-lg shadow-blue-500/10">
            <Truck className="h-7 w-7 text-blue-600 dark:text-blue-300" />
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <SectionHeading>{t("factory-production.otwTracking")}</SectionHeading>
              <span className="rounded-full border border-blue-400/20 bg-blue-500/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-200">
                {t("factory-production.incomingShipments")}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{t("factory-production.containerVisibilityDelaysEtas")}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300/40 bg-white/50 px-3 py-2 text-xs text-muted-foreground dark:border-white/10 dark:bg-slate-950/25">
          <CalendarDays className="h-4 w-4 text-blue-500" /> {t("factory-production.activeShipmentOverview")}
        </span>
      </div>
    </header>
  );
}
