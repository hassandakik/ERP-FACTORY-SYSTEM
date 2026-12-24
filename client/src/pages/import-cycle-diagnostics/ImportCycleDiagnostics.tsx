import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { CheckCircle2, AlertCircle, TrendingUp, TrendingDown, Minus, RefreshCw, RotateCcw } from "lucide-react";
import { componentConfig, CATEGORY_META } from "./importCycleDiagnosticsTypes";
import type { ImportCycleData } from "./importCycleDiagnosticsTypes";
import { useImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";
import { ImportCycleContainerAuditCard } from "./ImportCycleContainerAuditCard";
import { ImportCycleReconciliationCard } from "./ImportCycleReconciliationCard";
import { ImportCycleDiagnosticsIssuesCard } from "./ImportCycleDiagnosticsIssuesCard";
import { formatDateTime } from "@/lib/format";
import { voidAsync } from "@/lib/voidAsync";

/** The admin-only detailed reconciliation audit, loaded on request. */
function DetailedAuditCard({ m }: { m: ReturnType<typeof useImportCycleDiagnosticsModel> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Detailed reconciliation audit</CardTitle>
        <CardDescription>
          Admin-only snapshot; separate from the summary above. Uncategorized account examples may be limited by the
          server.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button variant="outline" disabled={m.auditLoading} onClick={() => void m.loadDetailedAudit()}>
          {m.auditLoading ? "Loading audit…" : "Load detailed audit"}
        </Button>
        {m.auditError && <p role="alert">The detailed audit could not be loaded. Retry or check access.</p>}
        {m.auditData && (
          <p className="text-xs text-muted-foreground">
            Audit loaded {formatDateTime(m.auditUpdatedAt)}.{" "}
            {m.auditData.containerAudit?.length === 0 ? "No offloaded containers in the audit." : ""}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default function ImportCycleDiagnostics() {
  const m = useImportCycleDiagnosticsModel();

  if (m.isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (m.error) {
    return (
      <div className="p-6">
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <span>Failed to load data: {(m.error as Error).message}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const netBalance = m.data?.netImportCycleBalance || 0;
  const isBalanced = Math.abs(netBalance) < 0.01;
  const components = m.data?.components || ({} as ImportCycleData["components"]);
  const issues = m.diagnosticsQuery.data?.issues || [];

  const activeComponents = componentConfig.filter(
    (c) => c.inFormula && (components[c.key as keyof typeof components] || 0) !== 0
  );
  const excludedComponents = componentConfig.filter(
    (c) => !c.inFormula && (components[c.key as keyof typeof components] || 0) !== 0
  );

  const assetComponents = activeComponents.filter((c) => c.category === "asset");
  const expenseComponents = activeComponents.filter((c) => c.category === "expense");
  const liabilityComponents = activeComponents.filter((c) => c.category === "liability");

  const assetTotal = assetComponents.reduce((s, c) => s + (components[c.key as keyof typeof components] || 0), 0);
  const expenseTotal = expenseComponents.reduce((s, c) => s + (components[c.key as keyof typeof components] || 0), 0);
  const liabilityTotal = liabilityComponents.reduce(
    (s, c) => s + (components[c.key as keyof typeof components] || 0),
    0
  );

  return (
    <div className="space-y-5 sm:p-4 md:p-6">
      {/* ── Header ── */}
      <PageHeader
        title="Import Cycle Balance"
        subtitle="Breakdown of what's driving your import cycle balance"
        backTarget="/settings"
        backButtonTestId="button-back-settings"
      >
        <Button onClick={voidAsync(() => m.refetch())} variant="outline" size="default" data-testid="button-refresh">
          <RefreshCw className="h-4 w-4 me-1.5" />
          Refresh
        </Button>
        <Button
          onClick={() => m.recalculateMutation.mutate()}
          disabled={m.recalculateMutation.isPending}
          variant="outline"
          data-testid="button-recalculate-equity"
        >
          <RotateCcw className="h-4 w-4 me-1.5" />
          {m.recalculateMutation.isPending ? "Recalculating…" : "Recalculate Equity"}
        </Button>
      </PageHeader>

      {/* ── Top summary: 3 buckets + net ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {(["asset", "expense", "liability"] as const).map((cat) => {
          const meta = CATEGORY_META[cat];
          const total = cat === "asset" ? assetTotal : cat === "expense" ? expenseTotal : liabilityTotal;
          return (
            <Card key={cat} className={`border ${meta.borderClass}`}>
              <CardContent className="pt-4 pb-4">
                <div className={`text-xs font-medium uppercase tracking-wide mb-1 ${meta.colorClass}`}>
                  {meta.label}
                </div>
                <div className={`text-xl font-bold tabular-nums ${meta.colorClass}`}>{m.formatAmount(total)}</div>
              </CardContent>
            </Card>
          );
        })}

        <Card className={isBalanced ? "border-success" : "border-destructive"}>
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Net Balance</span>
              {isBalanced ? (
                <Badge variant="outline" className="status-success text-[11px] px-1 py-0">
                  <CheckCircle2 className="h-2.5 w-2.5 me-0.5" />
                  Balanced
                </Badge>
              ) : (
                <Badge variant="destructive" className="text-[11px] px-1 py-0">
                  <AlertCircle className="h-2.5 w-2.5 me-0.5" />
                  Off
                </Badge>
              )}
            </div>
            <div
              className={`text-xl font-bold tabular-nums ${isBalanced ? "text-success-soft-foreground" : "text-destructive"}`}
            >
              {m.formatAmount(netBalance)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Diagnostics (only when imbalanced) ── */}
      {!isBalanced && <ImportCycleDiagnosticsIssuesCard m={m} issues={issues} />}

      {/* ── Components breakdown (grouped by category) ── */}
      <Card data-testid="card-components">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Balance Components</CardTitle>
          <CardDescription>All values included in the import cycle formula, grouped by category</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {(["asset", "expense", "liability"] as const).map((cat) => {
            const rows =
              cat === "asset" ? assetComponents : cat === "expense" ? expenseComponents : liabilityComponents;
            const catTotal = cat === "asset" ? assetTotal : cat === "expense" ? expenseTotal : liabilityTotal;
            const meta = CATEGORY_META[cat];
            if (rows.length === 0) return null;
            return (
              <div key={cat} className="border-b last:border-b-0">
                <div className={`px-4 py-2 flex items-center justify-between ${meta.bgClass}`}>
                  <span className={`text-xs font-semibold uppercase tracking-wide ${meta.colorClass}`}>
                    {meta.label}
                  </span>
                  <span className={`text-xs font-mono font-semibold ${meta.colorClass}`}>
                    {m.formatAmount(catTotal)}
                  </span>
                </div>
                <Table mobileLayout="cards">
                  <TableBody>
                    {rows.map((config) => {
                      const value = components[config.key as keyof typeof components] || 0;
                      return (
                        <TableRow
                          key={config.key}
                          data-testid={`component-row-${config.key}`}
                          className="hover:bg-muted/30"
                        >
                          <TableCell className="w-6 ps-4">
                            {config.sign === "+" ? (
                              <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />
                            ) : (
                              <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />
                            )}
                          </TableCell>
                          <TableCell className="text-sm">{config.label}</TableCell>
                          <TableCell className={`text-end font-mono text-sm pe-4 ${meta.colorClass}`}>
                            {m.formatAmount(value)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            );
          })}

          {/* Net total row */}
          <div
            className={`px-4 py-3 flex items-center justify-between ${isBalanced ? "bg-success-soft" : "bg-destructive/5"}`}
          >
            <span className="text-sm font-bold">Net Import Cycle Balance</span>
            <span
              className={`font-mono font-bold text-sm ${isBalanced ? "text-success-soft-foreground" : "text-destructive"}`}
            >
              {m.formatAmount(netBalance)}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* ── Reference values (excluded from formula) ── */}
      {excludedComponents.length > 0 && (
        <Card data-testid="card-excluded">
          {renderCardHeader()}
          <CardContent className="p-0">
            <Table mobileLayout="cards">
              <TableBody>
                {excludedComponents.map((config) => {
                  const value = components[config.key as keyof typeof components] || 0;
                  return (
                    <TableRow key={config.key} className="opacity-60" data-testid={`excluded-row-${config.key}`}>
                      <TableCell className="w-6 ps-4">
                        <Minus className="h-3.5 w-3.5 text-muted-foreground" />
                      </TableCell>
                      <TableCell className="text-sm">{config.label}</TableCell>
                      <TableCell className="text-end font-mono text-sm text-muted-foreground pe-4">
                        {m.formatAmount(value)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {m.canLoadDetailedAudit && <DetailedAuditCard m={m} />}

      {/* ── Reconciliation ── */}
      <ImportCycleReconciliationCard m={m} />

      {/* ── Container Offload Audit ── */}
      <ImportCycleContainerAuditCard m={m} />
    </div>
  );
}

function renderCardHeader() {
  return (
    <CardHeader className="pb-3">
      <CardTitle className="flex items-center gap-2 text-base">
        Reference Values
        <Badge variant="outline" className="text-xs">
          Not in formula
        </Badge>
      </CardTitle>
      <CardDescription>Tracked but excluded from the balance calculation to avoid double-counting</CardDescription>
    </CardHeader>
  );
}
