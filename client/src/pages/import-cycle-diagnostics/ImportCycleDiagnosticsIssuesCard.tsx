// Extracted from ./ImportCycleDiagnostics.tsx
import type { DiagnosticsData } from "./importCycleDiagnosticsTypes";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, AlertTriangle, Info, Wrench } from "lucide-react";
import type { useImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";
import type { DiagnosticIssue } from "@/pages/import-cycle-diagnostics/importCycleDiagnosticsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importCycleDiagnosticsCatalog } from "@/i18n/catalog/import-cycle-diagnostics";

/** Title with the number of issues. */
function IssuesCardHeader({ data }: { data: DiagnosticsData | undefined }) {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  return (
    <CardHeader className="pb-3">
      <CardTitle className="flex items-center gap-2 text-base">
        <Wrench className="h-4 w-4 text-warning-soft-foreground" />
        {t("import-cycle-diagnostics.potentialIssues")}
        {data?.summary && <IssueCounts summary={data.summary} />}
      </CardTitle>
      <CardDescription>{t("import-cycle-diagnostics.automaticallyDetectedSourcesOf")}</CardDescription>
    </CardHeader>
  );
}

export function ImportCycleDiagnosticsIssuesCard({
  m,
  issues,
}: {
  m: ReturnType<typeof useImportCycleDiagnosticsModel>;
  issues: DiagnosticIssue[];
}) {
  const { t, tNode } = useModuleTranslation(importCycleDiagnosticsCatalog);
  const { data, isLoading, isError, refetch } = m.diagnosticsQuery;
  return (
    <Card data-testid="card-diagnostics">
      <IssuesCardHeader data={data} />
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : isError ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("import-cycle-diagnostics.tryAgain")} />
        ) : issues.length === 0 ? (
          <div className="text-sm text-muted-foreground p-4 bg-muted rounded-md">
            {t("import-cycle-diagnostics.noSpecificIssuesDetected")}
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
                    <Info className="h-4 w-4 text-brand-soft-foreground mt-0.5 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="font-semibold text-sm">{issue.title}</span>
                      {issue.impact > 0 && (
                        <Badge variant="outline" className="text-xs">
                          {tNode("import-cycle-diagnostics.impact", { impact: m.formatAmount(issue.impact) })}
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
  const { tNode } = useModuleTranslation(importCycleDiagnosticsCatalog);
  return (
    <div className="flex gap-1.5 ms-1">
      {summary.criticalCount > 0 && (
        <Badge variant="destructive">
          {tNode("import-cycle-diagnostics.critical", { criticalCount: summary.criticalCount })}
        </Badge>
      )}
      {summary.warningCount > 0 && (
        <Badge variant="outline" className="status-warning">
          {tNode("import-cycle-diagnostics.warning", { warningCount: summary.warningCount })}
        </Badge>
      )}
    </div>
  );
}
