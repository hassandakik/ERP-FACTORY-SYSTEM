// Extracted from ./BalanceRepair.tsx
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileX } from "lucide-react";
import { IssueBadge, ModuleBadge, fmt } from "./useBalanceRepairState";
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
          <Badge variant="destructive" className="ml-1">
            {scan.voucherEntryMissing.length}
          </Badge>
        </CardTitle>
        <CardDescription>
          These rent payments have a voucher linked, but the voucher has no debit/credit entries (or the voucher was
          deleted). Fix will re-post the correct entries and restore the voucher if needed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>Module</TableHead>
              <TableHead>Tenant</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Cash Account</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Issue</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scan.voucherEntryMissing.map((d) => (
              <TableRow key={d.voucherId} data-testid={`row-voucher-missing-${d.voucherId}`}>
                <TableCell>
                  <ModuleBadge module={d.module} />
                </TableCell>
                <TableCell className="font-medium">{d.tenantName}</TableCell>
                <TableCell className="text-muted-foreground">{d.unitLabel}</TableCell>
                <TableCell className="text-muted-foreground text-xs">
                  {d.unitType === "SHOP" ? "Shop (Expense)" : "Warehouse (Income)"}
                </TableCell>
                <TableCell className="text-muted-foreground">{d.paymentDate}</TableCell>
                <TableCell className="text-muted-foreground">{d.cashAccountName}</TableCell>
                <TableCell className="text-right font-mono">{fmt(d.amount)}</TableCell>
                <TableCell>
                  <IssueBadge issue={d.issue} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
