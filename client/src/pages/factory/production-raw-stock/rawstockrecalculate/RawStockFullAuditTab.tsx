// Extracted from ./RawStockOperationsPanel.tsx
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { codeBadge, statusBadge } from "./presentation";
import type { FullAuditResult } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RecalcApplyResponse } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";

export function RawStockFullAuditTab({
  auditLoading,
  fullAudit,
  applyAllSafeMutation,
  handleApplyAllSafe,
  autoApplyFxMutation,
}: {
  auditLoading: boolean;
  fullAudit: FullAuditResult | undefined;
  applyAllSafeMutation: UseMutationResult<
    RecalcApplyResponse,
    unknown,
    { includeHistoricalContainers: boolean; includeCompletedBatches: boolean },
    unknown
  >;
  handleApplyAllSafe: () => void;
  autoApplyFxMutation: UseMutationResult<
    { results: { containerNumber: string; rate: number | null; applied: boolean; reason?: string }[]; applied: number },
    unknown,
    number[],
    unknown
  >;
}) {
  return (
    <div className="space-y-4">
      {auditLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !fullAudit ? (
        <div className="text-sm text-muted-foreground py-12 text-center">Loading audit...</div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Scanned", value: fullAudit.summary.totalContainersScanned, cls: "text-foreground" },
              { label: "Correct", value: fullAudit.summary.containersCorrect, cls: "text-success-soft-foreground" },
              { label: "Safe repairs", value: fullAudit.summary.safeRepairsAvailable, cls: "text-destructive-soft-foreground" },
              { label: "Unresolved FX", value: fullAudit.summary.unresolvedFxContainers, cls: "text-warning-soft-foreground" },
              {
                label: "Container cost mismatch",
                value: fullAudit.summary.containerCostMismatches,
                cls: "text-destructive-soft-foreground",
              },
              {
                label: "Active RS mismatch",
                value: fullAudit.summary.activeRawStockMismatches,
                cls: "text-destructive-soft-foreground",
              },
              { label: "Zero-cost sources", value: fullAudit.summary.zeroCostSources, cls: "text-destructive-soft-foreground" },
              {
                label: "Nonzero source mismatch",
                value: fullAudit.summary.nonZeroSourceCostMismatches,
                cls: "text-destructive-soft-foreground",
              },
            ].map(({ label, value, cls }) => (
              <div key={label} className="border rounded-md p-3 bg-card text-center space-y-1">
                <div className={`text-xl font-bold ${cls}`}>{value}</div>
                <div className="text-[11px] text-muted-foreground leading-tight">{label}</div>
              </div>
            ))}
          </div>

          {fullAudit.summary.safeRepairsAvailable > 0 && (
            <div className="flex items-center gap-3 border border-warning-soft-border bg-warning-soft rounded-md p-3">
              <ShieldAlert className="h-4 w-4 text-warning-soft-foreground shrink-0" />
              <p className="text-xs text-warning-soft-foreground flex-1">
                {fullAudit.summary.safeRepairsAvailable} container(s) can be automatically repaired. Use "Apply All
                Safe" to fix them all in one operation.
              </p>
              <Button
                size="sm"
                className="shrink-0 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={applyAllSafeMutation.isPending}
                onClick={handleApplyAllSafe}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {applyAllSafeMutation.isPending ? "Applying..." : "Apply All Safe"}
              </Button>
            </div>
          )}

          {/* Audit rows table */}
          <div className="border rounded-md overflow-hidden bg-card shadow-xs">
            <Table mobileLayout="cards">
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Container</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Issue Codes</TableHead>
                  <TableHead className="text-right">Repairable?</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fullAudit.rows
                  .filter((r) => !r.codes.includes("CORRECT") && !r.codes.includes("FULLY_USED"))
                  .map((r) => (
                    <TableRow key={r.containerId}>
                      <TableCell className="font-mono text-xs">{r.containerNumber}</TableCell>
                      <TableCell>{statusBadge(r.containerStatus)}</TableCell>
                      <TableCell>{r.codes.map(codeBadge)}</TableCell>
                      <TableCell className="text-right">
                        {r.safeToRepair ? (
                          <Badge variant="outline" className="text-success-soft-foreground border-success-soft-border bg-success-soft">
                            Yes
                          </Badge>
                        ) : r.codes.includes("MANUAL_REVIEW_REQUIRED") ? (
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 text-xs px-2 text-blue-600 border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20"
                              disabled={autoApplyFxMutation.isPending}
                              onClick={() => autoApplyFxMutation.mutate([r.containerId])}
                            >
                              Apply rate from FX table
                            </Button>
                            <Badge variant="outline" className="text-warning-soft-foreground border-warning-soft-border bg-warning-soft">
                              Manual review
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
