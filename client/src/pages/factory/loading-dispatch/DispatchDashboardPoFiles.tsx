import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { AlertTriangle, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Overview } from "./FactoryDispatchOrderDashboardTypes";

type Trip = Overview["trips"][number];
const poColumns = defineLoadedTableColumns(
  ["trip", "file", "po", "supplier", "container"] as const,
  { trip: "Trip", file: "File status", po: "ERP PO", supplier: "Supplier", container: "ERP container" },
  { trip: "number", file: "text", po: "text", supplier: "text", container: "text" },
  { trip: (r: Trip) => String(r.dispatchNumber), file: (r: Trip) => r.exportedAt ? "File generated" : "File not generated", po: (r: Trip) => r.poNumber, supplier: (r: Trip) => r.supplierCode, container: (r: Trip) => r.erpContainerNumber }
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
  const rules = useToolbarColumnRules(canFilter ? value.trips : [], poColumns, JSON.stringify([filterScope, canFilter]), "dispatch-overview-po", "PO file column filters");
  const shown = canFilter ? rules.filteredRows : value.trips;
  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-warning-soft-border bg-amber-50/70 p-3 text-xs text-warning-soft-foreground dark:bg-amber-950/20">
        <AlertTriangle className="me-1.5 inline h-4 w-4" />
        Downloading a Factory PO Excel does not import it. Supplier balances are created only when you manually validate
        and import it in Normal ERP.
      </div>
      {rules.controls}
      {rules.noMatches && <p className="text-sm text-muted-foreground">No matching PO files.</p>}
      {shown.map((t) => (
        <div
          key={t.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
        >
          <div className="min-w-0 space-y-1 text-xs">
            <p className="font-semibold">
              Trip #{t.dispatchNumber} · {t.exportedAt ? "File generated" : "File not generated"}
            </p>
            <p className="text-muted-foreground">
              ERP PO: {t.poNumber ?? "—"} · Supplier: {t.supplierCode ?? "—"}
            </p>
            <p className="text-muted-foreground">
              ERP Container: {t.erpContainerNumber ?? "—"} · Generated: {date(t.exportedAt)}
            </p>
            <p className="text-warning-soft-foreground">
              Import status: {t.exportedAt ? "Not confirmed by Factory" : "Not exported"}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpenTrip(Number(t.id))}>
            <FileSpreadsheet className="me-1.5 h-4 w-4" /> Open PO export
          </Button>
        </div>
      ))}
    </div>
  );
}
