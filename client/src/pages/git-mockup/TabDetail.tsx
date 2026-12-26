import { ViewUsd } from "@/components/ViewUsd";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { AlertTriangle, FileX, LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";
import { COMPANY_COLORS } from "./helpers";
import { WorkbookLegend, RealWorkbookBlock } from "./WorkbookBlock";
import { SearchField } from "@/components/ui/search-field";
import { GitDetailFlatTable } from "./GitDetailFlatTable";
import { useTabDetailState } from "./useTabDetailState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** Says why the container details did not load. */
function ContainerLoadError({ error }: { error: Error | null }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="rounded-md border border-destructive-soft-border bg-destructive-soft px-4 py-3 flex gap-3 items-start text-sm text-destructive-soft-foreground">
      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
      <div>
        <div className="font-semibold">{t("git-mockup.failedToLoadContainer")}</div>
        <div className="text-xs mt-0.5">{(error as Error)?.message ?? t("git-mockup.networkOrServerError")}</div>
      </div>
    </div>
  );
}

export function TabDetail() {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  const {
    view,
    setView,
    search,
    setSearch,
    isLoading,
    isError,
    error,
    allContainers,
    filtered,
    flatScope,
    totals,
    companies,
    summaryCards,
    modeSelector,
  } = useTabDetailState();

  if (isLoading)
    return (
      <div className="space-y-3">
        {modeSelector}
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 w-full rounded-md" />
        ))}
      </div>
    );

  if (isError)
    return (
      <div className="space-y-3">
        {modeSelector}
        <ContainerLoadError error={error} />
      </div>
    );

  return (
    <div className="space-y-4">
      {modeSelector}

      <TrackingSummaryCards summaryCards={summaryCards} />

      {allContainers.length === 0 ? (
        <EmptyState icon={FileX} title={t("git-mockup.noActiveContainersFound")} className="rounded-md px-6 py-10" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/80 p-3 shadow-sm">
            <SearchField
              placeholder={t("git-mockup.searchContainerCompanyTruck")}
              wrapperClassName="flex-1 max-w-sm max-sm:basis-full max-sm:max-w-none"
              className="h-9 rounded-lg border-border/70 bg-background/80 shadow-inner shadow-black/5"
              value={search}
              onValueChange={setSearch}
              data-testid="input-git-detail-search"
            />
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-muted-foreground">
              {filtered.length} {view === "flat" ? t("git-mockup.rowsBeforeColumnFilters") : t("git-mockup.rows")}
            </span>
            <div className="ms-auto flex items-center gap-1 rounded-xl bg-muted/65 p-1">
              <Button
                size="sm"
                variant={view === "workbook" ? "default" : "outline"}
                className={cn(
                  "gap-1.5 rounded-lg text-xs",
                  view === "workbook" && " bg-blue-600 text-white hover:bg-blue-700 "
                )}
                onClick={() => setView("workbook")}
                data-testid="button-view-workbook"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {t("git-mockup.workbook")}
              </Button>
              <Button
                size="sm"
                variant={view === "flat" ? "default" : "outline"}
                className={cn(
                  "gap-1.5 rounded-lg text-xs",
                  view === "flat" && " bg-blue-600 text-white hover:bg-blue-700 "
                )}
                onClick={() => setView("flat")}
                data-testid="button-view-flat"
              >
                <List className="h-3.5 w-3.5" />
                {t("git-mockup.flatTable")}
              </Button>
            </div>
          </div>

          {view === "workbook" ? (
            <div className="space-y-4">
              <WorkbookLegend />
              {companies.map((company, idx) => {
                const color = COMPANY_COLORS[idx % COMPANY_COLORS.length];
                return (
                  <RealWorkbookBlock
                    key={company.id}
                    companyName={company.name}
                    rows={company.rows}
                    headerBg={color.bg}
                    headerText={color.text}
                  />
                );
              })}
              {filtered.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300/40 bg-blue-600 px-4 py-3 text-xs font-bold text-white shadow-md shadow-violet-500/10">
                  <span>{tNode("git-mockup.totalAllCompaniesContainers", { count: filtered.length })}</span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      {t("git-mockup.ctrCost")} <ViewUsd value={totals.amount} />
                    </span>
                    <span>
                      {t("git-mockup.transport")} <ViewUsd value={totals.fee} precision={0} />
                    </span>
                    <span>
                      {t("git-mockup.duty3")} <ViewUsd value={totals.duty} precision={0} />
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <GitDetailFlatTable key={flatScope} scope={flatScope} rows={filtered} />
          )}
        </>
      )}
    </div>
  );
}

function TrackingSummaryCards({ summaryCards }: Pick<ReturnType<typeof useTabDetailState>, "summaryCards">) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label={t("git-mockup.containerTrackingSummary")}>
      {summaryCards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className={cn(
              "flex min-h-24 items-center gap-3 rounded-2xl border p-3 shadow-sm transition-shadow hover:shadow-md sm:p-4",
              card.style
            )}
          >
            <div
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12",
                card.iconStyle
              )}
            >
              <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-foreground/75">{card.label}</div>
              <div className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums">
                {card.value.toLocaleString("en-US")}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
