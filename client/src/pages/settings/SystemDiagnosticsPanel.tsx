import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Copy, Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useToast } from "@/hooks/use-toast";
import {
  DIAGNOSTIC_SCOPE_MISMATCH,
  downloadDiagnosticJson,
  fetchCompanyDiagnostic,
} from "@/lib/companyDiagnosticClient";
import { getSystemDiagnosticsCopy, type SystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import type { OperationalDiagnosticReport } from "@shared/operationalDiagnosticReport";
import { AccountingIntegrityPanel } from "./AccountingIntegrityPanel";
import { ConvergenceIntegrityPanel } from "./ConvergenceIntegrityPanel";
import { voidAsync } from "@/lib/voidAsync";

const endpoint = "/api/admin/operational-monitoring";

async function fetchDiagnostics(companyId: number, signal: AbortSignal): Promise<OperationalDiagnosticReport> {
  const report = await fetchCompanyDiagnostic<OperationalDiagnosticReport>({
    endpoint: `${endpoint}?format=diagnostic`,
    companyId,
    signal,
    responseField: "diagnosticReport",
    companyField: "eventScopeCompanyId",
  });
  if (report.scope !== "current-process") throw new Error(DIAGNOSTIC_SCOPE_MISMATCH);
  return report;
}

type EvidenceProps = { report: OperationalDiagnosticReport; copy: SystemDiagnosticsCopy };

function DiagnosticActions({ report, copy }: EvidenceProps) {
  const { toast } = useToast();
  const json = JSON.stringify(report, null, 2);
  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(json);
      toast({ title: copy.copied });
    } catch {
      toast({ title: copy.copyFailed, variant: "destructive" });
    }
  };
  const downloadReport = () => downloadDiagnosticJson(report, `diagnostics-company-${report.eventScopeCompanyId}.json`);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-xs text-muted-foreground">
        <span className="font-semibold">{report.status.toUpperCase()}</span> · {copy.build}: {report.buildVersion} ·{" "}
        {report.generatedAt}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={voidAsync(copyReport)}>
          <Copy className="me-2 h-4 w-4" /> {copy.copy}
        </Button>
        <Button variant="outline" size="sm" onClick={downloadReport}>
          <Download className="me-2 h-4 w-4" /> {copy.download}
        </Button>
      </div>
    </div>
  );
}

function DiagnosticMetrics({ report, copy }: EvidenceProps) {
  const metrics = [
    [copy.errorRate, `${report.summary.serverErrorPercent}%`],
    [copy.slowRate, `${report.summary.slowRequestPercent}%`],
    [copy.waiting, report.summary.databasePoolWaiting],
    [copy.active, report.summary.activeRequests],
    [copy.heap, report.summary.heapUsedMb],
    [copy.critical, report.summary.recentCriticalEvents],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
      {metrics.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold tabular-nums">{value}</p>
        </div>
      ))}
    </div>
  );
}

function DiagnosticFrequentErrors({ report, copy }: EvidenceProps) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">{copy.frequentErrors}</h4>
      <p className="text-xs text-muted-foreground">{copy.frequentErrorsNote}</p>
      {report.frequentErrors.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.frequentErrorsEmpty}</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {report.frequentErrors.map((error) => (
            <li key={`${error.status}-${error.message}`} className="flex gap-3 rounded-lg border p-2">
              <span className="font-semibold tabular-nums">{error.count}×</span>
              <span className="min-w-0 flex-1 wrap-break-word">{error.message}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{error.status}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function DiagnosticIncidents({ report, copy }: EvidenceProps) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">{copy.incidents}</h4>
      {report.recentEvents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
      ) : (
        report.recentEvents.map((event, index) => (
          <div key={`${event.timestamp}-${index}`} className="rounded-lg border p-3 text-sm">
            <p className="break-all font-medium">{event.code}</p>
            <p className="text-xs text-muted-foreground">
              {event.category} · {event.severity} · {event.timestamp}
            </p>
            {event.requestId && <p className="break-all font-mono text-xs">{event.requestId}</p>}
          </div>
        ))
      )}
    </div>
  );
}

function DiagnosticEvidence({ report, copy }: EvidenceProps) {
  return (
    <div className="space-y-4">
      <DiagnosticActions report={report} copy={copy} />
      <DiagnosticMetrics report={report} copy={copy} />
      <div className="space-y-1">
        <h4 className="font-medium">{copy.alerts}</h4>
        {report.alerts.map((alert) => (
          <p key={alert.code} className="text-sm text-muted-foreground">
            {alert.code} · {alert.status} · {alert.value} / {alert.threshold} {alert.unit}
          </p>
        ))}
      </div>
      <DiagnosticFrequentErrors report={report} copy={copy} />
      <DiagnosticIncidents report={report} copy={copy} />
    </div>
  );
}

function DiagnosticsContent({ companyId, copy }: { companyId: number; copy: SystemDiagnosticsCopy }) {
  const query = useQuery({
    queryKey: [endpoint, "diagnostic", companyId],
    queryFn: ({ signal }) => fetchDiagnostics(companyId, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <div className="space-y-4">
      <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
        <RefreshCw className="me-2 h-4 w-4" /> {copy.refresh}
      </Button>
      {query.isFetching && (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.loading}
        </p>
      )}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {copy.loadFailed}
          <ErrorHelpButton />
        </p>
      )}
      {!query.isFetching && !query.isError && query.data && <DiagnosticEvidence report={query.data} copy={copy} />}
      <AccountingIntegrityPanel companyId={companyId} copy={copy} />
      <ConvergenceIntegrityPanel companyId={companyId} copy={copy} />
    </div>
  );
}

function SystemDiagnosticsPanel({ companyId }: { companyId: number | undefined }) {
  const { language } = useApplicationLanguage();
  const copy = getSystemDiagnosticsCopy(language);
  const [open, setOpen] = useState(false);
  return (
    <Card data-testid="system-diagnostics-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" /> {copy.title}
        </CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button variant="outline" onClick={() => setOpen((value) => !value)} aria-expanded={open} disabled={!companyId}>
          {open ? copy.close : copy.open}
        </Button>
        {!companyId && <p className="text-sm text-muted-foreground">{copy.noCompany}</p>}
        {open && companyId && <DiagnosticsContent key={companyId} companyId={companyId} copy={copy} />}
      </CardContent>
    </Card>
  );
}

export function OwnerSystemDiagnosticsPanel({ role, companyId }: { role?: string; companyId?: number }) {
  return hasRolePermission(role, "company.owner") ? <SystemDiagnosticsPanel companyId={companyId} /> : null;
}
