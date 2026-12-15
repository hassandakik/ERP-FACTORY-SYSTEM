import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { fmtAmount, type Overview } from "./FactoryDispatchOrderDashboardTypes";

type Charge = Overview["charges"][number];

/**
 * Overview Charges tab: the complete order-overview charge list (uncapped).
 * Amount is money and is never offered; the summary cards keep every charge.
 */
export const overviewChargeColumns = defineLoadedTableColumns(
  ["name", "account", "appliesTo", "status"] as const,
  { name: "Charge", account: "Ledger account", appliesTo: "Applies to", status: "Status" },
  { name: "text", account: "text", appliesTo: "text", status: "text" },
  {
    name: (charge: Charge) => charge.name || null,
    account: (charge: Charge) => charge.accountName || charge.accountCode || null,
    appliesTo: (charge: Charge) =>
      charge.dispatchNumber === null ? "Original loading" : "Trip #" + charge.dispatchNumber,
    status: (charge: Charge) => charge.status.toLowerCase(),
  }
);

export function ChargeSummaryCards({ summary }: { summary: Overview["summary"] }) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {(
        [
          ["Trip billable", summary.billableCharges],
          ["Trip discounts", summary.discounts],
          ["Original loading charges", summary.originalOrderCharges],
          ["Internal costs", summary.internalExpenses],
        ] as const
      ).map(([label, amount]) => (
        <div key={label} className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-mono text-base font-semibold">$ {fmtAmount(amount)}</p>
        </div>
      ))}
    </div>
  );
}
