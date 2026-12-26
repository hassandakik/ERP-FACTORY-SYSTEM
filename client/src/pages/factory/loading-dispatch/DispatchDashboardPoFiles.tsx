import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { AlertTriangle, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Overview } from "./FactoryDispatchOrderDashboardTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

type Trip = Overview["trips"][number];
const poColumns = defineLoadedTableColumns(
  ["trip", "file", "po", "supplier", "container"] as const,
  labelSet(
    {
      trip: "factory-loading.trip",
      file: "factory-loading.fileStatus",
      po: "factory-loading.erpPo",
      supplier: "factory-loading.supplier",
      container: "factory-loading.erpContainer",
    },
    factoryLoadingText
  ),
  { trip: "number", file: "text", po: "text", supplier: "text", container: "text" },
  {
    trip: (r: Trip) => String(r.dispatchNumber),
    file: (r: Trip) =>
      r.exportedAt
        ? factoryLoadingText("factory-loading.fileGenerated")
        : factoryLoadingText("factory-loading.fileNotGenerated"),
    po: (r: Trip) => r.poNumber,
    supplier: (r: Trip) => r.supplierCode,
    container: (r: Trip) => r.erpContainerNumber,
  }
);
export function DispatchDashboardPoFiles({
  value,
  date,
  onOpenTrip,
  filterScope,
  canFilter,
}: {
  value: Overview;
  filterScope: string;
  canFilter: boolean;
  date: (value: string | null | undefined) => string;
  onOpenTrip: (id: number) => void;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  const rules = useToolbarColumnRules(
    canFilter ? value.trips : [],
    poColumns,
    JSON.stringify([filterScope, canFilter]),
    "dispatch-overview-po",
    mt("factory-loading.poFileColumnFilters")
  );
  const shown = canFilter ? rules.filteredRows : value.trips;
  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-warning-soft-border bg-amber-50/70 p-3 text-xs text-warning-soft-foreground dark:bg-amber-950/20">
        <AlertTriangle className="me-1.5 inline h-4 w-4" />
        {mt("factory-loading.downloadingAFactoryPo")}
      </div>
      {rules.controls}
      {rules.noMatches && <p className="text-sm text-muted-foreground">{mt("factory-loading.noMatchingPoFiles")}</p>}
      {shown.map((t) => (
        <div
          key={t.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
        >
          <div className="min-w-0 space-y-1 text-xs">
            <p className="font-semibold">
              {mtNode("factory-loading.trip3", {
                dispatchNumber: t.dispatchNumber,
                value: t.exportedAt ? mt("factory-loading.fileGenerated") : mt("factory-loading.fileNotGenerated"),
              })}
            </p>
            <p className="text-muted-foreground">
              {mtNode("factory-loading.erpPoSupplier", {
                poNumber: t.poNumber ?? "—",
                supplierCode: t.supplierCode ?? "—",
              })}
            </p>
            <p className="text-muted-foreground">
              {mtNode("factory-loading.erpContainerGenerated", {
                erpContainerNumber: t.erpContainerNumber ?? "—",
                date: date(t.exportedAt),
              })}
            </p>
            <p className="text-warning-soft-foreground">
              {mtNode("factory-loading.importStatus", {
                value: t.exportedAt ? mt("factory-loading.notConfirmedByFactory") : mt("factory-loading.notExported"),
              })}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpenTrip(Number(t.id))}>
            <FileSpreadsheet className="me-1.5 h-4 w-4" /> {mt("factory-loading.openPoExport")}
          </Button>
        </div>
      ))}
    </div>
  );
}
