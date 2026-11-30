import { ShieldCheck } from "lucide-react";
import type { SystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import type { AccountingIntegritySummary } from "@shared/accountingIntegritySummary";
import { companyDiagnosticFilename } from "@/lib/companyDiagnosticClient";
import { CompanyDiagnosticCheckPanel, type DiagnosticCheckEvidence } from "./CompanyDiagnosticCheckPanel";

type Props = { companyId: number; copy: SystemDiagnosticsCopy };

function projectAccountingEvidence(
  report: AccountingIntegritySummary,
  copy: SystemDiagnosticsCopy
): DiagnosticCheckEvidence {
  return {
    outcome: `${copy.integrityTrialBalance}: ${report.trialBalanceBalanced ? copy.integrityBalanced : copy.integrityUnbalanced}`,
    caption: `${report.status.toUpperCase()} · ${report.generatedAt}`,
    filename: companyDiagnosticFilename("accounting-integrity", report.companyId),
    metrics: [
      { label: copy.integrityPassed, value: report.counts.pass },
      { label: copy.integrityWarnings, value: report.counts.warn },
      { label: copy.integrityFailures, value: report.counts.fail },
    ],
    rows: report.checks.map((check) => ({
      key: check.key,
      code: check.key,
      detail: check.status.toUpperCase(),
      count: check.count,
    })),
  };
}

export function AccountingIntegrityPanel({ companyId, copy }: Props) {
  return (
    <CompanyDiagnosticCheckPanel<AccountingIntegritySummary>
      companyId={companyId}
      endpoint="/api/accounting/integrity?format=diagnostic"
      responseField="integritySummary"
      icon={ShieldCheck}
      testId="accounting-integrity"
      copy={{
        title: copy.integrityTitle,
        description: copy.integrityDescription,
        run: copy.integrityRun,
        running: copy.integrityRunning,
        failed: copy.integrityFailed,
        download: copy.integrityDownload,
        count: copy.integrityCheckCount,
      }}
      project={(report) => projectAccountingEvidence(report, copy)}
    />
  );
}
