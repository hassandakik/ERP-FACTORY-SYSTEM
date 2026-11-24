// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { AlertTriangle, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Overview } from "@/pages/factory/FactoryDispatchOrderDashboardTypes";

export function FactoryDispatchOrderDashboardSection4({
  value,
  date,
  onOpenTrip,
}: {
  value: Overview;
  date: (s: string | null | undefined) => string;
  onOpenTrip: (dispatchId: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-700/40 dark:bg-amber-950/20 dark:text-amber-100">
        <AlertTriangle className="mr-1.5 inline h-4 w-4" />
        Downloading a Factory PO Excel does not import it. Supplier balances are created only when you manually validate
        and import it in Normal ERP.
      </div>
      {value.trips.map((t) => (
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
            <p className="text-amber-700 dark:text-amber-300">
              Import status: {t.exportedAt ? "Not confirmed by Factory" : "Not exported"}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpenTrip(Number(t.id))}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Open PO export
          </Button>
        </div>
      ))}
    </div>
  );
}
