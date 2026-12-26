// Extracted from ./ProfessionalFinancialStatements.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Figure, number } from "./ProfessionalFinancialStatementsExportedCsv";
import type { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { professionalFinancialStatementsCatalog } from "@/i18n/catalog/professional-financial-statements";

export function FinancialStatementsCashFlowCard({
  now,
  prior,
}: {
  now: NonNullable<ReturnType<typeof useProfessionalFinancialStatementsQuery>["now"]>;
  prior: ReturnType<typeof useProfessionalFinancialStatementsQuery>["prior"];
}) {
  const { t, tNode } = useModuleTranslation(professionalFinancialStatementsCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("professional-financial-statements.cashFlowWorkpaperClassificatio")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("professional-financial-statements.thisIsAProvisional")}</p>
        <Figure
          label={t("professional-financial-statements.openingCashAndBank")}
          current={now.cashFlow.openingCashUsd}
          previous={prior?.cashFlow.openingCashUsd}
        />
        <Figure
          label={t("professional-financial-statements.operatingCashMovements")}
          current={now.cashFlow.operatingUsd}
          previous={prior?.cashFlow.operatingUsd}
        />
        <Figure
          label={t("professional-financial-statements.investingCashMovements")}
          current={now.cashFlow.investingUsd}
          previous={prior?.cashFlow.investingUsd}
        />
        <Figure
          label={t("professional-financial-statements.financingCashMovements")}
          current={now.cashFlow.financingUsd}
          previous={prior?.cashFlow.financingUsd}
        />
        <Figure
          label={t("professional-financial-statements.unclassifiedCashMovements")}
          current={now.cashFlow.unclassifiedUsd}
          previous={prior?.cashFlow.unclassifiedUsd}
        />
        <Figure
          label={t("professional-financial-statements.totalCashChangeFrom")}
          current={now.cashFlow.recognizedCashMovementUsd}
          previous={prior?.cashFlow.recognizedCashMovementUsd}
        />
        <Figure
          label={t("professional-financial-statements.canonicalCashAccountMovement")}
          current={now.cashFlow.actualCashMovementUsd}
          previous={prior?.cashFlow.actualCashMovementUsd}
        />
        <Figure
          label={t("professional-financial-statements.cashFlowReconciliationDifferen")}
          current={now.cashFlow.cashFlowClassificationDifferenceUsd}
          previous={prior?.cashFlow.cashFlowClassificationDifferenceUsd}
        />
        <Figure
          label={t("professional-financial-statements.closingCashAndBank")}
          current={now.cashFlow.closingCashUsd}
          previous={prior?.cashFlow.closingCashUsd}
        />
        <p className="text-xs text-muted-foreground">
          {tNode("professional-financial-statements.vouchersHaveCashBank", {
            sourceVoucherCount: now.cashFlow.sourceVoucherCount,
            value: now.cashFlow.sampleTruncated ? ` ${t("professional-financial-statements.showingTheLatest250")}` : "",
          })}
        </p>
        <div className="max-h-[470px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-start">
                <th className="p-2">{t("professional-financial-statements.voucher")}</th>
                <th className="p-2">{t("professional-financial-statements.date")}</th>
                <th className="p-2 text-end">{t("professional-financial-statements.cashDeltaUsd")}</th>
                <th className="p-2">{t("professional-financial-statements.provisionalClassification")}</th>
              </tr>
            </thead>
            <tbody>
              {now.cashFlow.sourceSample.map((v) => (
                <tr key={v.voucherId} className="border-b">
                  <td className="p-2">{v.voucherNumber}</td>
                  <td className="p-2">{v.bookedOn}</td>
                  <td className="p-2 text-end tabular-nums">{number(v.changeUsd)}</td>
                  <td className="p-2">{v.classification}</td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </CardContent>
    </Card>
  );
}
