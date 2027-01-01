import { currencySymbol } from "@shared/currencyCatalog";
import type { ReactNode } from "react";
import { Ship, Building2, Package, Boxes, ChevronDown, Coins } from "lucide-react";
import { EmptyState } from "@/components/ui/page-state";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { OtwNotes, OtwCurrencyInline } from "./ContainerBadges";
import { otwContainerByCurrency, otwNum, otwFmtCcy, OTW_STATUS_LABEL } from "./otwHelpers";
import type { ContainerWithSupplier } from "./otwHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

interface OtwSupplierGroup {
  supplierId: number | null;
  supplierName: string;
  containers: ContainerWithSupplier[];
  totalKg: number;
  totalsByCurrency: Record<string, number>;
}

interface OtwGrandTotals {
  containers: number;
  kg: number;
  totalsByCurrency: Record<string, number>;
}

interface OtwSummaryViewProps {
  otwContainers: ContainerWithSupplier[];
  otwSupplierGroups: OtwSupplierGroup[];
  otwGrandTotals: OtwGrandTotals;
  openOtwGroups: Set<string>;
  toggleOtwGroup: (key: string) => void;
  fmtOtwKg: (n: number) => string;
  onViewContainer: (c: ContainerWithSupplier) => void;
  columnControls: ReactNode;
}

function OtwGrandTotalBar({ otwGrandTotals, fmtOtwKg }: Pick<OtwSummaryViewProps, "otwGrandTotals" | "fmtOtwKg">) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div
      className="sticky bottom-0 z-20 overflow-hidden rounded-2xl border border-brand/20 bg-card/95 shadow-lg shadow-brand/5 backdrop-blur-xl"
      data-testid="div-otw-grand-total"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 w-1 bg-brand " />
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)] sm:gap-0 sm:p-5">
        <div className="flex items-center gap-3 sm:border-e sm:border-border/70 sm:pe-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand-soft-foreground">
            <Package className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t("factory-containers.containers4")}</p>
            <p
              className="font-mono text-2xl font-bold tabular-nums tracking-tight"
              data-testid="text-otw-grand-containers"
            >
              {otwGrandTotals.containers}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:border-e sm:border-border/70 sm:px-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand-soft-foreground">
            <Boxes className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t("factory-containers.totalKg2")}</p>
            <p className="font-mono text-2xl font-bold tabular-nums tracking-tight" data-testid="text-otw-grand-kg">
              {fmtOtwKg(otwGrandTotals.kg)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:ps-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
            <Coins className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              {t("factory-containers.totalValueByCurrency")}
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2" data-testid="text-otw-grand-totals">
              {Object.entries(otwGrandTotals.totalsByCurrency)
                .filter(([, v]) => v > 0)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([ccy, amt]) => (
                  <div key={ccy} className="flex flex-col">
                    <span className="text-xs text-muted-foreground">{ccy}</span>
                    <span className="whitespace-nowrap font-mono text-xl font-bold tabular-nums tracking-tight">
                      {otwFmtCcy(currencySymbol(ccy), amt)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OtwSummaryView({
  otwContainers,
  otwSupplierGroups,
  otwGrandTotals,
  openOtwGroups,
  toggleOtwGroup,
  fmtOtwKg,
  onViewContainer,
  columnControls,
}: OtwSummaryViewProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="space-y-5" data-testid="factory-containers-summary">
      <OtwNotes />

      {otwContainers.length === 0 ? (
        <EmptyState icon={Ship} title={t("factory-containers.noContainersCurrentlyOn")} />
      ) : (
        <>
          {columnControls}
          <div className="space-y-3" aria-label={t("factory-containers.containerSuppliers")}>
            {otwSupplierGroups.map((group, idx) => {
              const key = String(group.supplierId ?? "none");
              const isOpen = openOtwGroups.has(key);
              return (
                <Collapsible key={key} open={isOpen} onOpenChange={() => toggleOtwGroup(key)}>
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className={`group flex w-full flex-wrap items-center gap-x-4 gap-y-3 border border-border/70 bg-card/90 px-4 py-4 text-start shadow-sm transition-all hover:border-brand/35 hover:bg-brand/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 sm:flex-nowrap sm:px-5 ${isOpen ? "rounded-t-2xl border-b-0 bg-brand/5" : "rounded-2xl"}`}
                      data-testid={`row-otw-supplier-${key}`}
                      aria-label={t("factory-containers.containers3", {
                        supplierName: String(group.supplierName),
                        count: String(group.containers.length),
                      })}
                    >
                      <span
                        className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${idx % 2 === 0 ? "bg-brand/10 text-brand-soft-foreground" : "bg-brand/10 text-brand-soft-foreground"}`}
                      >
                        <Building2 className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight sm:text-base">
                        {group.supplierName}
                      </span>
                      <Badge
                        variant="secondary"
                        className="shrink-0 rounded-full border border-border/60 px-2.5 py-1 text-xs font-semibold"
                      >
                        {tNode("factory-containers.ctrs", { count: group.containers.length })}
                      </Badge>
                      <span className="hidden w-28 shrink-0 text-end font-mono text-sm tabular-nums text-muted-foreground sm:block">
                        {tNode("factory-containers.kg4", { fmtOtwKg: fmtOtwKg(group.totalKg) })}
                      </span>
                      <span className="min-w-[110px] shrink-0 text-end text-foreground">
                        <OtwCurrencyInline amounts={group.totalsByCurrency} />
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="overflow-x-auto rounded-b-2xl border border-t-0 border-border/70 bg-card/90">
                      <DataTable
                        columns={[
                          {
                            id: "container",
                            header: t("factory-containers.container2"),
                            headerClassName: "ps-4",
                            className: "font-mono font-semibold",
                            cell: ({ c }) => c.containerNumber,
                            footer: factoryContainersText("factory-containers.supplierTotal"),
                            footerClassName: "text-muted-foreground",
                          },
                          {
                            id: "origin",
                            header: t("factory-containers.origin"),
                            className: "text-muted-foreground",
                            cell: ({ c }) => c.origin || "—",
                          },
                          {
                            id: "kg",
                            header: "KG",
                            numeric: true,
                            className: "font-mono",
                            cell: ({ c }) => fmtOtwKg(otwNum(c.totalKg)),
                            footer: <>{tNode("factory-containers.kg4", { fmtOtwKg: fmtOtwKg(group.totalKg) })}</>,
                            footerClassName: "font-mono font-semibold",
                          },
                          {
                            id: "value",
                            header: t("factory-containers.value"),
                            align: "end",
                            cell: ({ byCurrency }) => <OtwCurrencyInline amounts={byCurrency} />,
                            footer: <OtwCurrencyInline amounts={group.totalsByCurrency} />,
                          },
                          {
                            id: "status",
                            header: t("factory-containers.status"),
                            cell: ({ c }) => <Badge variant="outline">{OTW_STATUS_LABEL[c.status] || c.status}</Badge>,
                          },
                        ]}
                        rows={group.containers.map((c) => {
                          const byCurrency = otwContainerByCurrency(c);
                          return { c, byCurrency };
                        })}
                        rowKey={({ c }) => c.id}
                        onRowClick={({ c }) => onViewContainer(c)}
                        rowProps={({ c }) => ({
                          className: "border-border/40 transition-colors hover:bg-brand/5",
                          "data-testid": `row-otw-container-${c.id}`,
                        })}
                      />
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>

          <OtwGrandTotalBar otwGrandTotals={otwGrandTotals} fmtOtwKg={fmtOtwKg} />
        </>
      )}
    </div>
  );
}
