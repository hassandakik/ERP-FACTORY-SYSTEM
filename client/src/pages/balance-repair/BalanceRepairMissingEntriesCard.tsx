// Extracted from ./BalanceRepair.tsx
import { formatFixed } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { FileX } from "lucide-react";
import { IssueBadge, ModuleBadge } from "./useBalanceRepairState";
import type { useBalanceRepairState } from "./useBalanceRepairState";

export function BalanceRepairMissingEntriesCard({
  scan,
}: {
  scan: NonNullable<ReturnType<typeof useBalanceRepairState>["scan"]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileX className="h-5 w-5" />
          Missing Debit / Credit Entries
          <Badge variant="destructive" className="ms-1">
            {scan.voucherEntryMissing.length}
          </Badge>
        </CardTitle>
        <CardDescription>
          These rent payments have a voucher linked, but the voucher has no debit/credit entries (or the voucher was
          deleted). Fix will re-post the correct entries and restore the voucher if needed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          rows={scan.voucherEntryMissing}
          rowKey={(d) => d.voucherId}
          rowProps={(d) => ({ "data-testid": `row-voucher-missing-${d.voucherId}` })}
          columns={[
            { id: "module", header: "Module", cell: (d) => <ModuleBadge module={d.module} /> },
            { id: "tenant", header: "Tenant", phone: "title", className: "font-medium", cell: (d) => d.tenantName },
            { id: "unit", header: "Unit", className: "text-muted-foreground", cell: (d) => d.unitLabel },
            {
              id: "type",
              header: "Type",
              className: "text-muted-foreground text-xs",
              cell: (d) => (d.unitType === "SHOP" ? "Shop (Expense)" : "Warehouse (Income)"),
            },
            { id: "date", header: "Date", className: "text-muted-foreground", cell: (d) => d.paymentDate },
            {
              id: "cash",
              header: "Cash Account",
              className: "text-muted-foreground",
              cell: (d) => d.cashAccountName,
            },
            {
              id: "amount",
              header: "Amount",
              numeric: true,
              className: "font-mono",
              cell: (d) => formatFixed(d.amount),
            },
            { id: "issue", header: "Issue", cell: (d) => <IssueBadge issue={d.issue} /> },
          ]}
        />
      </CardContent>
    </Card>
  );
}
