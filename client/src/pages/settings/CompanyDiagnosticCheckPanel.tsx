import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useQuery } from "@tanstack/react-query";
import { Download, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadDiagnosticJson, fetchCompanyDiagnostic } from "@/lib/companyDiagnosticClient";

export interface DiagnosticCheckCopy {
  title: string;
  description: string;
  run: string;
  running: string;
  failed: string;
  download: string;
  count: string;
}

export interface DiagnosticCheckEvidence {
  outcome: string;
  caption: string;
  filename: string;
  metrics: Array<{ label: string; value: number }>;
  rows: Array<{ key: string; code: string; detail: string; count: number }>;
}

interface Props<T> {
  companyId: number;
  endpoint: string;
  responseField: string;
  icon: LucideIcon;
  testId: string;
  copy: DiagnosticCheckCopy;
  project: (report: T) => DiagnosticCheckEvidence;
}

function CheckMetrics({ metrics }: Pick<DiagnosticCheckEvidence, "metrics">) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {metrics.map(({ label, value }) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold tabular-nums">{value}</p>
        </div>
      ))}
    </div>
  );
}

function CheckRows({ rows, countLabel }: { rows: DiagnosticCheckEvidence["rows"]; countLabel: string }) {
  return (
    <div className="max-h-80 space-y-2 overflow-auto">
      {rows.map((row) => (
        <div key={row.key} className="rounded-lg border p-2 text-sm">
          <p className="break-all font-medium">{row.code}</p>
          <p className="text-xs text-muted-foreground">
            {row.detail} · {countLabel}: {row.count}
          </p>
        </div>
      ))}
    </div>
  );
}

function CheckResult({
  report,
  evidence,
  copy,
  testId,
}: {
  report: unknown;
  evidence: DiagnosticCheckEvidence;
  copy: DiagnosticCheckCopy;
  testId: string;
}) {
  return (
    <div className="space-y-3" data-testid={`${testId}-evidence`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{evidence.outcome}</p>
        <Button variant="outline" size="sm" onClick={() => downloadDiagnosticJson(report, evidence.filename)}>
          <Download className="me-2 h-4 w-4" /> {copy.download}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{evidence.caption}</p>
      <CheckMetrics metrics={evidence.metrics} />
      <CheckRows rows={evidence.rows} countLabel={copy.count} />
    </div>
  );
}

/** Common manual, company-scoped diagnostic workflow. It never polls or repairs records. */
export function CompanyDiagnosticCheckPanel<T>({
  companyId,
  endpoint,
  responseField,
  icon: Icon,
  testId,
  copy,
  project,
}: Props<T>) {
  const query = useQuery({
    queryKey: [endpoint, "diagnostic", companyId],
    queryFn: async ({ signal }) => {
      const report = await fetchCompanyDiagnostic<T>({
        endpoint,
        companyId,
        signal,
        responseField,
        companyField: "companyId",
      });
      project(report);
      return report;
    },
    enabled: false,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <section className="space-y-3 rounded-xl border p-4" data-testid={`${testId}-panel`}>
      <h3 className="flex items-center gap-2 font-semibold">
        <Icon className="h-4 w-4" /> {copy.title}
      </h3>
      <p className="text-sm text-muted-foreground">{copy.description}</p>
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        {copy.run}
      </Button>
      {query.isFetching && (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.running}
        </p>
      )}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {copy.failed}
          <ErrorHelpButton />
        </p>
      )}
      {!query.isFetching && !query.isError && query.data && (
        <CheckResult report={query.data} evidence={project(query.data)} copy={copy} testId={testId} />
      )}
    </section>
  );
}
