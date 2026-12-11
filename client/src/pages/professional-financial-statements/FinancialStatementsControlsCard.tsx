// Extracted from ./ProfessionalFinancialStatements.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Package } from "@/pages/professional-financial-statements/ProfessionalFinancialStatementsExportedCsv";
import type { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";

export function FinancialStatementsControlsCard({
  pkg,
  now,
  prior,
}: {
  pkg: Package;
  now: NonNullable<ReturnType<typeof useProfessionalFinancialStatementsQuery>["now"]>;
  prior: ReturnType<typeof useProfessionalFinancialStatementsQuery>["prior"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Financial statement controls and disclosures</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-semibold">Financial certification has not been granted.</p>
        <p className="text-sm">
          Current-period historical FX:
          {pkg.historicalFx.legacyCompatibilityMode
            ? " legacy compatibility only (not validated)"
            : pkg.historicalFx.ready
              ? " ready (not certification)"
              : " unresolved records detected"}
          . Entries flagged: {pkg.historicalFx.unresolvedEntryCount}, vouchers flagged:{" "}
          {pkg.historicalFx.unresolvedVoucherCount}.
        </p>
        <p className="text-xs text-muted-foreground">{pkg.historicalFx.caveat}</p>
        {pkg.comparisonHistoricalFx && (
          <>
            <p className="text-sm">
              Comparison-period historical FX:
              {pkg.comparisonHistoricalFx.legacyCompatibilityMode
                ? " legacy compatibility only (not validated)"
                : pkg.comparisonHistoricalFx.ready
                  ? " ready (not certification)"
                  : " unresolved records detected"}
              . Entries flagged: {pkg.comparisonHistoricalFx.unresolvedEntryCount}, vouchers flagged:{" "}
              {pkg.comparisonHistoricalFx.unresolvedVoucherCount}.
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
            Comparison: {text}
          </p>
        ))}
        {prior?.controls.warnings.map((text, i) => (
          <p key={`comparison-warning-${i}`} className="text-sm">
            Comparison: {text}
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
