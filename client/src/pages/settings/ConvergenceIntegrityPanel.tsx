import { useQuery } from "@tanstack/react-query";
import { Download, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadDiagnosticJson, fetchCompanyDiagnostic } from "@/lib/companyDiagnosticClient";
import type { SystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import type { ConvergenceDiagnosticSummary } from "@shared/convergenceDiagnosticSummary";

type Props = { companyId: number; copy: SystemDiagnosticsCopy };
const endpoint = "/api/admin/convergence-reconciliation?format=diagnostic";

function ConvergenceEvidence({ report, copy }: { report: ConvergenceDiagnosticSummary; copy: SystemDiagnosticsCopy }) {
  const metrics = [
    [copy.convergenceAccounting, report.accountingSnapshots],
    [copy.convergenceStock, report.stockSnapshots],
    [copy.convergenceIssues, report.discrepancyCount],
  ];
  return (
    <div className="space-y-3" data-testid="convergence-integrity-evidence">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{report.clean ? copy.convergenceClean : copy.convergenceReview}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => downloadDiagnosticJson(report, `reconciliation-company-${report.companyId}.json`)}
        >
          <Download className="me-2 h-4 w-4" /> {copy.convergenceDownload}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{report.generatedAt}</p>
      <div className="grid grid-cols-3 gap-2">
        {metrics.map(([label, value]) => (
          <div key={label} className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <div className="max-h-80 space-y-2 overflow-auto">
        {report.checks.map((check) => (
          <div key={`${check.domain}:${check.code}`} className="rounded-lg border p-2 text-sm">
            <p className="break-all font-medium">{check.code}</p>
            <p className="text-xs text-muted-foreground">
              {check.domain} · {copy.integrityCheckCount}: {check.count}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConvergenceIntegrityPanel({ companyId, copy }: Props) {
  const query = useQuery({
    queryKey: [endpoint, companyId],
    queryFn: ({ signal }) =>
      fetchCompanyDiagnostic<ConvergenceDiagnosticSummary>({
        endpoint,
        companyId,
        signal,
        responseField: "convergenceSummary",
        companyField: "companyId",
      }),
    enabled: false,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <section className="space-y-3 rounded-xl border p-4" data-testid="convergence-integrity-panel">
      <h3 className="flex items-center gap-2 font-semibold">
        <Scale className="h-4 w-4" /> {copy.convergenceTitle}
      </h3>
      <p className="text-sm text-muted-foreground">{copy.convergenceDescription}</p>
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        {copy.convergenceRun}
      </Button>
      {query.isFetching && (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.convergenceRunning}
        </p>
      )}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {copy.convergenceFailed}
        </p>
      )}
      {!query.isFetching && !query.isError && query.data && <ConvergenceEvidence report={query.data} copy={copy} />}
    </section>
  );
}
