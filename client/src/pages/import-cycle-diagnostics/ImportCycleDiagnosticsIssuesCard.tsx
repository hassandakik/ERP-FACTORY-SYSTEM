// Extracted from ./ImportCycleDiagnostics.tsx
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, AlertTriangle, Info, Wrench } from "lucide-react";
import type { useImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";
import type { DiagnosticIssue } from "@/pages/import-cycle-diagnostics/importCycleDiagnosticsTypes";

export function ImportCycleDiagnosticsIssuesCard({
  m,
  issues,
}: {
  m: ReturnType<typeof useImportCycleDiagnosticsModel>;
  issues: DiagnosticIssue[];
}) {
  const { data, isLoading, isError, refetch } = m.diagnosticsQuery;
  return (
    <Card data-testid="card-diagnostics">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Wrench className="h-4 w-4 text-warning-soft-foreground" />
          Potential Issues
          {data?.summary && <IssueCounts summary={data.summary} />}
        </CardTitle>
        <CardDescription>Automatically detected sources of imbalance</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : isError ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
        ) : issues.length === 0 ? (
          <div className="text-sm text-muted-foreground p-4 bg-muted rounded-md">
            No specific issues detected. Review the component breakdown below to identify the source manually.
          </div>
        ) : (
          <div className="space-y-3">
            {issues.map((issue) => (
              <div
                key={issue.id}
                className={`p-4 rounded-md border ${
                  issue.severity === "critical"
                    ? "border-destructive/40 bg-destructive/5"
                    : issue.severity === "warning"
                      ? "border-warning-soft-border bg-warning-soft"
                      : "border-border bg-muted/40"
                }`}
                data-testid={`issue-${issue.id}`}
              >
                <div className="flex items-start gap-3">
                  {issue.severity === "critical" ? (
                    <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                  ) : issue.severity === "warning" ? (
                    <AlertTriangle className="h-4 w-4 text-warning-soft-foreground mt-0.5 shrink-0" />
                  ) : (
                    <Info className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="font-semibold text-sm">{issue.title}</span>
                      {issue.impact > 0 && (
                        <Badge variant="outline" className="text-xs">
                          Impact: {m.formatAmount(issue.impact)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mb-2">{issue.description}</p>
                    <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Wrench className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>{issue.howToFix}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function IssueCounts({ summary }: { summary: { criticalCount: number; warningCount: number } }) {
  return (
    <div className="flex gap-1.5 ms-1">
      {summary.criticalCount > 0 && <Badge variant="destructive">{summary.criticalCount} Critical</Badge>}
      {summary.warningCount > 0 && (
        <Badge variant="outline" className="status-warning">
          {summary.warningCount} Warning
        </Badge>
      )}
    </div>
  );
}
