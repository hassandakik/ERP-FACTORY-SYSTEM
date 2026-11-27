import { useQuery } from "@tanstack/react-query";
import { Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/downloadBlob";
import type { SystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import type { AccountingIntegritySummary } from "@shared/accountingIntegritySummary";

type Props = { companyId: number; copy: SystemDiagnosticsCopy };

async function fetchIntegritySummary(companyId: number, signal: AbortSignal): Promise<AccountingIntegritySummary> {
  const response = await fetch("/api/accounting/integrity?format=diagnostic", {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as { integritySummary?: AccountingIntegritySummary };
  const report = payload.integritySummary;
  if (report?.schemaVersion !== 1 || report.companyId !== companyId) throw new Error("INTEGRITY_SCOPE_MISMATCH");
  return report;
}

function IntegrityEvidence({ report, copy }: { report: AccountingIntegritySummary; copy: SystemDiagnosticsCopy }) {
  const downloadReport = () =>
    downloadBlob(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
      `accounting-integrity-company-${report.companyId}.json`
    );
  const metrics = [
    [copy.integrityPassed, report.counts.pass],
    [copy.integrityWarnings, report.counts.warn],
    [copy.integrityFailures, report.counts.fail],
  ];
  return (
    <div className="space-y-3" data-testid="accounting-integrity-evidence">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {copy.integrityTrialBalance}: {report.trialBalanceBalanced ? copy.integrityBalanced : copy.integrityUnbalanced}
        </p>
        <Button variant="outline" size="sm" onClick={downloadReport}>
          <Download className="me-2 h-4 w-4" /> {copy.integrityDownload}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {report.status.toUpperCase()} · {report.generatedAt}
      </p>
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
          <div key={check.key} className="rounded-lg border p-2 text-sm">
            <p className="break-all font-medium">{check.key}</p>
            <p className="text-xs text-muted-foreground">
              {check.status.toUpperCase()} · {copy.integrityCheckCount}: {check.count}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Expensive checks run only on explicit request; no background polling or repair. */
export function AccountingIntegrityPanel({ companyId, copy }: Props) {
  const query = useQuery({
    queryKey: ["/api/accounting/integrity", "diagnostic", companyId],
    queryFn: ({ signal }) => fetchIntegritySummary(companyId, signal),
    enabled: false,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <section className="space-y-3 rounded-xl border p-4" data-testid="accounting-integrity-panel">
      <h3 className="flex items-center gap-2 font-semibold">
        <ShieldCheck className="h-4 w-4" /> {copy.integrityTitle}
      </h3>
      <p className="text-sm text-muted-foreground">{copy.integrityDescription}</p>
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        {copy.integrityRun}
      </Button>
      {query.isFetching && (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.integrityRunning}
        </p>
      )}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {copy.integrityFailed}
        </p>
      )}
      {!query.isFetching && !query.isError && query.data && <IntegrityEvidence report={query.data} copy={copy} />}
    </section>
  );
}
