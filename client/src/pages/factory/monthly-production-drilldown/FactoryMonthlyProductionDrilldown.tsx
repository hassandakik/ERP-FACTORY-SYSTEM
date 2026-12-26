import { ErrorText } from "@/components/error-help/ErrorText";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Package } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { DrilldownBack, format, kg, monthText, validMonths } from "./FactoryMonthlyProductionWorkers";
import { PaginationBar } from "@/components/PaginationBar";
import { useFactoryMonthlyProductionBalesState } from "./useFactoryMonthlyProductionBalesState";
import { MonthlyProductionBaleFilters } from "./MonthlyProductionBaleFilters";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
export { FactoryMonthlyProductionWorkers } from "./FactoryMonthlyProductionWorkers";
const dateLabel = (value: string | null) => (value ? value.slice(0, 10) : "—");

export function FactoryMonthlyProductionBales() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const state = useFactoryMonthlyProductionBalesState();
  const {
    backToWorkers,
    changeView,
    data,
    dt,
    enabled,
    error,
    isLoading,
    months,
    name,
    page,
    setPage,
    totalPages,
    view,
  } = state;

  return (
    <main className="space-y-4 p-3 sm:p-5" data-testid="monthly-production-bales">
      <DrilldownBack onClick={backToWorkers} label={t("factory-production.backToWorkers")} />
      <PageHeader
        title={t("factory-production.producedBales")}
        subtitle={monthText(validMonths(months) ? months : "")}
      />
      {!enabled ? (
        <p className="rounded-lg border p-6 text-destructive">{t("factory-production.invalidWorkerOrMonth")}</p>
      ) : isLoading ? (
        <p className="rounded-lg border p-8 text-muted-foreground">{t("factory-production.loadingBaleDetails")}</p>
      ) : error ? (
        <MonthlyProductionError state={state} />
      ) : (
        data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{data.product.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {tNode("factory-production.worker3", {
                    articleCode: data.product.articleCode,
                    name: <strong>{name}</strong>,
                  })}
                </p>
              </div>
              <div className="rounded-lg border bg-card px-4 py-2">
                <span className="block text-xs text-muted-foreground">
                  {t("factory-production.totalProducedBales")}
                </span>
                <strong className="inline-flex items-center gap-2 text-xl tabular-nums">
                  <Package className="h-5 w-5" />
                  {format(data.totalBales)}
                </strong>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {view === "condensed"
                  ? t("factory-production.groupedByProductionDate")
                  : t("factory-production.individualBalesWithReference")}
              </p>
              <BaleViewToggle view={view} changeView={changeView} />
            </div>
            <MonthlyProductionBaleFilters state={state} />
            {renderProducedBales({ dt, view, data, state })}
            {renderBaleTable({ view, data, state })}
            <PaginationBar
              page={page}
              totalPages={totalPages}
              total={data.totalRows}
              pageSize={data.limit}
              onPageChange={setPage}
              noun={view === "condensed" ? t("factory-production.dates") : t("factory-production.bales3")}
            />
          </>
        )
      )}
    </main>
  );
}

function MonthlyProductionError({ state }: { state: ReturnType<typeof useFactoryMonthlyProductionBalesState> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { error, refetch } = state;
  return (
    <ErrorText className="rounded-lg border p-8 text-destructive">
      {error instanceof Error ? error.message : t("factory-production.unableToLoadBales")}
      <Button variant="outline" size="sm" className="ms-3" onClick={() => void refetch()}>
        {uiLabel("retry")}
      </Button>
      {state.headerFilters && (
        <Button variant="ghost" size="sm" onClick={() => state.setHeaderFilters("")}>
          {uiLabel("clearColumnFilters")}
        </Button>
      )}
    </ErrorText>
  );
}

type ProductionState = ReturnType<typeof useFactoryMonthlyProductionBalesState>;
function BaleViewToggle({ view, changeView }: Pick<ProductionState, "view" | "changeView">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <ToggleGroup aria-label={t("factory-production.baleTableView")}>
      <ToggleGroupItem
        pressed={view === "condensed"}
        data-testid="bales-view-condensed"
        onClick={() => changeView("condensed")}
      >
        {t("factory-production.condensed")}
      </ToggleGroupItem>
      <ToggleGroupItem
        pressed={view === "detailed"}
        data-testid="bales-view-detailed"
        onClick={() => changeView("detailed")}
      >
        {t("factory-production.detailed")}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

type LoadedBales = {
  state: ProductionState;
  data: NonNullable<ProductionState["data"]>;
  view: ProductionState["view"];
};

function renderProducedBales({ dt, view, data, state }: LoadedBales & Pick<ProductionState, "dt">) {
  return (
    <section
      className="space-y-3 md:hidden phone-land:block"
      aria-label={`${dt("produced")} ${dt("bales")}`}
      data-testid="monthly-production-bales-mobile"
    >
      {view === "condensed"
        ? data.groups.map((group) => (
            <article key={group.date} className="rounded-xl border bg-card p-3 shadow-sm">
              <span className="text-xs text-muted-foreground">{dateLabel(group.date)}</span>
              <h3 className="mt-1 break-words text-sm font-semibold">{group.productName}</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-muted/30 p-2">
                  <span className="block text-xs text-muted-foreground">{dt("quantity")}</span>
                  <strong className="tabular-nums">{format(group.quantity)}</strong>
                </div>
                <div className="rounded-lg bg-muted/30 p-2">
                  <span className="block text-xs text-muted-foreground">{dt("weightKg")}</span>
                  <strong className="tabular-nums">{kg(group.weightKg)}</strong>
                </div>
              </div>
            </article>
          ))
        : data.bales.map((bale) => (
            <article key={bale.id} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs text-muted-foreground">{dt("referenceNumber")}</span>
                  <strong className="block break-all font-mono text-sm">{bale.referenceNumber}</strong>
                  <span className="block break-all text-xs text-muted-foreground">{bale.baleCode}</span>
                </div>
                <span className="rounded-lg bg-muted px-2 py-1 text-xs">{bale.status.replaceAll("_", " ")}</span>
              </div>
              <h3 className="mt-2 break-words text-sm font-medium">{bale.productName || data.product.name}</h3>
              <p className="break-all text-xs text-muted-foreground">{bale.articleCode || data.product.articleCode}</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <span>
                  {dt("date")}: {dateLabel(bale.stockEntryDate || bale.finalizedAt)}
                </span>
                <span>
                  {dt("weightKg")}: {kg(bale.weightKg)}
                </span>
                <span>
                  {dt("quantity")}: {format(bale.quantity)}
                </span>
                <span className="break-words">{[bale.category, bale.grade].filter(Boolean).join(" · ") || "—"}</span>
                <span className="col-span-2 break-words">
                  {dt("location")}: {bale.locationName || "—"}
                </span>
              </div>
            </article>
          ))}
      {data.totalRows === 0 && (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          {state.headerFilters ? <FactoryProductionMessage k="factory-production.noBalesMatchThe" /> : dt("noBales")}
        </p>
      )}
    </section>
  );
}

function renderBaleTable({ view, data, state }: LoadedBales) {
  return (
    <div className="hidden overflow-x-auto rounded-xl border bg-card md:block phone-land:hidden">
      {view === "condensed" ? (
        <CondensedBaleTable data={data} />
      ) : (
        <MobileCardsTable
          data-mobile-card-density="compact"
          className="w-full min-w-[1000px] text-sm tabular-nums"
          data-testid="bales-detailed-table"
        >
          <thead className="bg-muted">
            <tr>
              <th className="p-3 text-start">
                <FactoryProductionMessage k="factory-production.referenceNumber2" />
              </th>
              <th className="p-3 text-start">
                <FactoryProductionMessage k="factory-production.baleCode" />
              </th>
              <th className="p-3 text-start">
                <FactoryProductionMessage k="factory-production.stockEntryDate" />
              </th>
              <th className="p-3 text-start">
                <FactoryProductionMessage k="factory-production.productArticle" />
              </th>
              <th className="p-3 text-end">{uiLabel("weightKg")}</th>
              <th className="p-3 text-end">
                <FactoryProductionMessage k="factory-production.qtyOnBale" />
              </th>
              <th className="p-3 text-start">
                <FactoryProductionMessage k="factory-production.categoryGrade" />
              </th>
              <th className="p-3 text-start">{uiLabel("location")}</th>
              <th className="p-3 text-start">{uiLabel("status")}</th>
            </tr>
          </thead>
          <tbody>
            {data.bales.map((bale) => (
              <tr key={bale.id} className="border-t hover:bg-accent/30">
                <td className="p-3 font-semibold">{bale.referenceNumber}</td>
                <td className="p-3">{bale.baleCode}</td>
                <td className="p-3">{dateLabel(bale.stockEntryDate || bale.finalizedAt)}</td>
                <td className="p-3">
                  <span className="block font-medium">{bale.productName || data.product.name}</span>
                  <span className="text-xs text-muted-foreground">{bale.articleCode || data.product.articleCode}</span>
                </td>
                <td className="p-3 text-end">{kg(bale.weightKg)}</td>
                <td className="p-3 text-end">{format(bale.quantity)}</td>
                <td className="p-3">{[bale.category, bale.grade].filter(Boolean).join(" · ") || "—"}</td>
                <td className="p-3">{bale.locationName || "—"}</td>
                <td className="p-3">{bale.status.replaceAll("_", " ")}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      )}
      {data.totalRows === 0 && (
        <p className="p-6 text-center text-muted-foreground">
          {state.headerFilters ? (
            <FactoryProductionMessage k="factory-production.noBalesMatchThe" />
          ) : (
            <FactoryProductionMessage k="factory-production.noBalesForThis" />
          )}
        </p>
      )}
    </div>
  );
}

function CondensedBaleTable({ data }: { data: LoadedBales["data"] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <MobileCardsTable
      data-mobile-card-density="compact"
      className="w-full min-w-[420px] text-sm tabular-nums"
      data-testid="bales-condensed-table"
    >
      <thead className="bg-muted">
        <tr>
          <th className="p-2.5 text-start">{uiLabel("date")}</th>
          <th className="p-2.5 text-start">{t("factory-production.productName2")}</th>
          <th className="p-2.5 text-end">{uiLabel("qty")}</th>
          <th className="p-2.5 text-end">{uiLabel("weightKg")}</th>
        </tr>
      </thead>
      <tbody>
        {data.groups.map((group) => (
          <tr key={group.date} className="border-t hover:bg-accent/30">
            <td className="whitespace-nowrap px-2.5 py-2">{dateLabel(group.date)}</td>
            <td className="px-2.5 py-2 font-medium">{group.productName}</td>
            <td className="px-2.5 py-2 text-end font-semibold">{format(group.quantity)}</td>
            <td className="px-2.5 py-2 text-end">{kg(group.weightKg)}</td>
          </tr>
        ))}
      </tbody>
    </MobileCardsTable>
  );
}
