// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { FileText, Package, Truck, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fmtAmount, fmtCount, type Overview } from "./FactoryDispatchOrderDashboardTypes";

export function DispatchDashboardSummary({ value, label }: { value: Overview; label: (status: string) => string }) {
  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        {value.order.customerName && <Badge variant="outline">{value.order.customerName}</Badge>}
        <Badge variant="outline">{value.order.containerNumber ?? "No container number"}</Badge>
        <Badge variant="secondary">{label(value.order.status)}</Badge>
        {value.summary.signed && <Badge variant="outline">Signed reconciliation</Badge>}
        {value.summary.finalized && (
          <Badge variant="outline">Invoice {value.invoice?.invoiceNumber ?? value.order.invoiceNumber}</Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {(
          [
            [
              "Trucks closed",
              fmtCount(value.summary.closedTrips) + " / " + fmtCount(value.summary.tripCount),
              Truck,
            ],
            ["Physically scanned", fmtCount(value.summary.uniqueScannedBales) + " bales", Package],
            [
              "Posted trip receivable",
              value.schemaReady ? "$ " + fmtAmount(value.summary.tripCustomerTotal) : "Not installed",
              Wallet,
            ],
            [
              "One final invoice",
              value.summary.finalized ? "$ " + fmtAmount(value.summary.invoiceTotal) : "Not finalized",
              FileText,
            ],
          ] as const
        ).map(([heading, number, Icon]) => (
          <div key={heading} className="flex min-w-0 gap-2 rounded-xl border border-border bg-muted/30 p-3">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">{heading}</p>
              <p className="mt-1 break-words font-mono text-sm font-semibold">{number}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
