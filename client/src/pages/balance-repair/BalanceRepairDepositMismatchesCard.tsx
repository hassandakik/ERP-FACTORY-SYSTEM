// Extracted from ./BalanceRepair.tsx
import { formatFixed } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShieldCheck } from "lucide-react";
import { IssueBadge, ModuleBadge } from "./useBalanceRepairState";
import type { useBalanceRepairState } from "./useBalanceRepairState";

export function BalanceRepairDepositMismatchesCard({
  scan,
}: {
  scan: NonNullable<ReturnType<typeof useBalanceRepairState>["scan"]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" />
          Guarantee / Deposit Mismatches
          <Badge variant="destructive" className="ms-1">
            {scan.depositFlagMismatches.length}
          </Badge>
        </CardTitle>
        <CardDescription className="space-y-1">
          <span className="block">Three types of issues are detected:</span>
          <span className="block text-warning-soft-foreground font-medium">
            No ledger entry — guarantee shows green in the UI but no accounting voucher exists (posted without a cash
            account). Fix resets the flag so you can re-post it properly with a cash account.
          </span>
          {/* prettier-ignore */}
          <span className="block">
            Flag not set — a GUAR voucher exists in the ledger but the contract flag is still false. Fix sets the
            flag.
          </span>
          <span className="block">
            Amount mismatch — flag and voucher both exist but the recorded amount on the contract differs from the
            actual voucher. Fix syncs the contract to match the voucher.
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>Module</TableHead>
              <TableHead>Tenant</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>Issue</TableHead>
              <TableHead className="text-end">Contract Amount</TableHead>
              <TableHead className="text-end">Voucher Amount</TableHead>
              <TableHead className="text-end">Fix Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scan.depositFlagMismatches.map((d) => (
              <TableRow key={d.contractId} data-testid={`row-deposit-${d.contractId}`}>
                <TableCell>
                  <ModuleBadge module={d.module} />
                </TableCell>
                <TableCell className="font-medium">{d.tenantName}</TableCell>
                <TableCell className="text-muted-foreground">{d.unitLabel}</TableCell>
                <TableCell>
                  <IssueBadge issue={d.issue} />
                </TableCell>
                <TableCell className="text-end font-mono">{formatFixed(d.guaranteeAmount)}</TableCell>
                <TableCell className="text-end font-mono text-muted-foreground">
                  {d.issue === "AMOUNT_MISMATCH" ? (
                    formatFixed(d.voucherAmount ?? 0)
                  ) : d.issue === "STALE_FLAG" ? (
                    <span className="text-destructive">None</span>
                  ) : (
                    formatFixed(d.guaranteeAmount)
                  )}
                </TableCell>
                <TableCell className="text-end text-sm text-muted-foreground">
                  {d.issue === "STALE_FLAG" && (
                    <span className="text-warning-soft-foreground font-medium">
                      Reset to Unposted — re-post required
                    </span>
                  )}
                  {d.issue === "MISSING_FLAG" && (
                    <span className="text-success-soft-foreground">Set flag to Posted</span>
                  )}
                  {d.issue === "AMOUNT_MISMATCH" && (
                    <span>
                      Sync: {formatFixed(d.guaranteeAmount)} → {formatFixed(d.voucherAmount ?? 0)}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
