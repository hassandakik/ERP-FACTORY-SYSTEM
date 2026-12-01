import { Scale } from "lucide-react";
import type { SystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import type { ConvergenceDiagnosticSummary } from "@shared/convergenceDiagnosticSummary";
import { companyDiagnosticFilename } from "@/lib/companyDiagnosticClient";
import { CompanyDiagnosticCheckPanel, type DiagnosticCheckEvidence } from "./CompanyDiagnosticCheckPanel";

type Props = { companyId: number; copy: SystemDiagnosticsCopy };

function projectConvergenceEvidence(
  report: ConvergenceDiagnosticSummary,
  copy: SystemDiagnosticsCopy
): DiagnosticCheckEvidence {
  return {
    outcome: report.clean ? copy.convergenceClean : copy.convergenceReview,
    caption: report.generatedAt,
    filename: companyDiagnosticFilename("reconciliation", report.companyId),
    metrics: [
      { label: copy.convergenceAccounting, value: report.accountingSnapshots },
      { label: copy.convergenceStock, value: report.stockSnapshots },
      { label: copy.convergenceIssues, value: report.discrepancyCount },
    ],
    rows: report.checks.map((check) => ({
      key: `${check.domain}:${check.code}`,
      code: check.code,
      detail: check.domain,
      count: check.count,
    })),
  };
}

export function ConvergenceIntegrityPanel({ companyId, copy }: Props) {
  return (
    <CompanyDiagnosticCheckPanel<ConvergenceDiagnosticSummary>
      companyId={companyId}
      endpoint="/api/admin/convergence-reconciliation?format=diagnostic"
      responseField="convergenceSummary"
      icon={Scale}
      testId="convergence-integrity"
      copy={{
        title: copy.convergenceTitle,
        description: copy.convergenceDescription,
        run: copy.convergenceRun,
        running: copy.convergenceRunning,
        failed: copy.convergenceFailed,
        download: copy.convergenceDownload,
        count: copy.integrityCheckCount,
      }}
      project={(report) => projectConvergenceEvidence(report, copy)}
    />
  );
}
