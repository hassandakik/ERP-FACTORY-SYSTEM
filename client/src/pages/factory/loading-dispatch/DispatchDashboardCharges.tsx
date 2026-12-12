import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { Badge } from "@/components/ui/badge";
import { fmtAmount, type Overview } from "./FactoryDispatchOrderDashboardTypes";

type Charge = Overview["charges"][number];
const chargeColumns = defineLoadedTableColumns(
  ["name", "kind", "status", "trip"] as const,
  { name: "Charge", kind: "Type", status: "Status", trip: "Trip" },
  { name: "text", kind: "text", status: "text", trip: "text" },
  { name: (r: Charge) => r.name, kind: (r: Charge) => r.kind === "ORDER" ? "Original order" : r.kind, status: (r: Charge) => r.status, trip: (r: Charge) => r.dispatchNumber === null ? "Parent loading" : "Trip #" + r.dispatchNumber }
);
export function DispatchDashboardCharges({ value, label, filterScope, canFilter }: { value: Overview; label: (status: string) => string; filterScope: string; canFilter: boolean }) {
  const rules = useToolbarColumnRules(canFilter ? value.charges : [], chargeColumns, JSON.stringify([filterScope, canFilter]), "dispatch-overview-charges", "Charge column filters");
  const shown = canFilter ? rules.filteredRows : value.charges;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Billable trip charges and discounts are included in posted trip totals; original loading charges are separate.
        Internal costs do not increase the customer invoice.
      </p>
      {rules.controls}
      {!shown.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">{rules.active ? "No matching charges." : "No charges recorded."}</p>
      )}
      {shown.map((c) => (
        <div
          key={c.kind + "-" + c.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{c.name}</p>
              <Badge variant="outline">{c.kind === "ORDER" ? "Original order" : label(c.kind)}</Badge>
              <Badge variant="secondary">{label(c.status)}</Badge>
            </div>
            <p className="mt-1 text-muted-foreground">
              {c.dispatchNumber === null ? "Parent loading" : "Trip #" + c.dispatchNumber} ·
              {c.accountCode ? " " + c.accountCode + " — " + (c.accountName ?? "") : " Ledger account missing"}
              {c.offsetAccountCode ? " · Offset " + c.offsetAccountCode : ""}
              {c.postedVoucherId ? " · Voucher #" + c.postedVoucherId : ""}
            </p>
          </div>
          <strong className="font-mono text-sm">
            {c.kind === "DISCOUNT" ? "− " : ""}$ {fmtAmount(c.amount)}
          </strong>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Trip billable</p>
          <strong>$ {fmtAmount(value.summary.billableCharges)}</strong>
        </div>
        <div>
          <p className="text-muted-foreground">Trip discounts</p>
          <strong>$ {fmtAmount(value.summary.discounts)}</strong>
        </div>
        <div>
          <p className="text-muted-foreground">Original order charges</p>
          <strong>$ {fmtAmount(value.summary.originalOrderCharges)}</strong>
        </div>
        <div>
          <p className="text-muted-foreground">Posted internal expenses</p>
          <strong>$ {fmtAmount(value.summary.internalExpenses)}</strong>
        </div>
      </div>
    </div>
  );
}
