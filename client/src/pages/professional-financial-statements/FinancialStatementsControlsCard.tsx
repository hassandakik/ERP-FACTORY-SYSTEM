// Extracted from ./ProfessionalFinancialStatements.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Package } from "@/pages/professional-financial-statements/ProfessionalFinancialStatementsExportedCsv";
import type { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { professionalFinancialStatementsCatalog } from "@/i18n/catalog/professional-financial-statements";

export function FinancialStatementsControlsCard({
  pkg,
  now,
  prior,
}: {
  pkg: Package;
  now: NonNullable<ReturnType<typeof useProfessionalFinancialStatementsQuery>["now"]>;
  prior: ReturnType<typeof useProfessionalFinancialStatementsQuery>["prior"];
}) {
  const { t, tNode } = useModuleTranslation(professionalFinancialStatementsCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("professional-financial-statements.financialStatementControlsAnd")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-semibold">{t("professional-financial-statements.financialCertificationHasNot")}</p>
        <p className="text-sm">
          {tNode("professional-financial-statements.currentPeriodHistoricalFx", {
            value: pkg.historicalFx.legacyCompatibilityMode
              ? ` ${t("professional-financial-statements.legacyCompatibilityOnlyNot")}`
              : pkg.historicalFx.ready
                ? ` ${t("professional-financial-statements.readyNotCertification")}`
                : ` ${t("professional-financial-statements.unresolvedRecordsDetected")}`,
            unresolvedEntryCount: pkg.historicalFx.unresolvedEntryCount,
            unresolvedVoucherCount: pkg.historicalFx.unresolvedVoucherCount,
          })}
        </p>
        <p className="text-xs text-muted-foreground">{pkg.historicalFx.caveat}</p>
        {pkg.comparisonHistoricalFx && (
          <>
            <p className="text-sm">
              {tNode("professional-financial-statements.comparisonPeriodHistoricalFx", {
                value: pkg.comparisonHistoricalFx.legacyCompatibilityMode
                  ? ` ${t("professional-financial-statements.legacyCompatibilityOnlyNot")}`
                  : pkg.comparisonHistoricalFx.ready
                    ? ` ${t("professional-financial-statements.readyNotCertification")}`
                    : ` ${t("professional-financial-statements.unresolvedRecordsDetected")}`,
                unresolvedEntryCount: pkg.comparisonHistoricalFx.unresolvedEntryCount,
                unresolvedVoucherCount: pkg.comparisonHistoricalFx.unresolvedVoucherCount,
              })}
            </p>
            <p className="text-xs text-muted-foreground">{pkg.comparisonHistoricalFx.caveat}</p>
          </>
        )}
        {now.controls.blockers.map((text, i) => (
          <p key={i} className="text-sm text-destructive">
            {text}
          </p>
        ))}
        {now.controls.warnings.map((text, i) => (
          <p key={i} className="text-sm">
            {text}
          </p>
        ))}
        {prior?.controls.blockers.map((text, i) => (
          <p key={`comparison-blocker-${i}`} className="text-sm text-destructive">
            {tNode("professional-financial-statements.comparison", { text })}
          </p>
        ))}
        {prior?.controls.warnings.map((text, i) => (
          <p key={`comparison-warning-${i}`} className="text-sm">
            {tNode("professional-financial-statements.comparison", { text })}
          </p>
        ))}
        {Object.entries(pkg.disclosure).map(([key, value]) => (
          <div key={key} className="border-b pb-2">
            <p className="text-sm font-semibold">{key}</p>
            <p className="text-sm text-muted-foreground">{value}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
