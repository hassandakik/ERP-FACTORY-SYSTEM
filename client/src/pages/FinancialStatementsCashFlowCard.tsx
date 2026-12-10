// Extracted from ./ProfessionalFinancialStatements.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Figure, number } from "./ProfessionalFinancialStatementsExportedCsv";
import type { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function FinancialStatementsCashFlowCard({
  now,
  prior,
}: {
  now: NonNullable<ReturnType<typeof useProfessionalFinancialStatementsQuery>["now"]>;
  prior: ReturnType<typeof useProfessionalFinancialStatementsQuery>["prior"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cash-flow workpaper — classification pending review</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          This is a provisional direct cash journal classification, not a certified IAS 7 or GAAP cash-flow statement.
          Mixed-purpose and multi-line vouchers are unclassified.
        </p>
        <Figure
          label="Opening cash and bank accounts"
          current={now.cashFlow.openingCashUsd}
          previous={prior?.cashFlow.openingCashUsd}
        />
        <Figure
          label="Operating cash movements"
          current={now.cashFlow.operatingUsd}
          previous={prior?.cashFlow.operatingUsd}
        />
        <Figure
          label="Investing cash movements"
          current={now.cashFlow.investingUsd}
          previous={prior?.cashFlow.investingUsd}
        />
        <Figure
          label="Financing cash movements"
          current={now.cashFlow.financingUsd}
          previous={prior?.cashFlow.financingUsd}
        />
        <Figure
          label="Unclassified cash movements"
          current={now.cashFlow.unclassifiedUsd}
          previous={prior?.cashFlow.unclassifiedUsd}
        />
        <Figure
          label="Total cash change from voucher lines"
          current={now.cashFlow.recognizedCashMovementUsd}
          previous={prior?.cashFlow.recognizedCashMovementUsd}
        />
        <Figure
          label="Canonical cash-account movement"
          current={now.cashFlow.actualCashMovementUsd}
          previous={prior?.cashFlow.actualCashMovementUsd}
        />
        <Figure
          label="Cash-flow reconciliation difference"
          current={now.cashFlow.cashFlowClassificationDifferenceUsd}
          previous={prior?.cashFlow.cashFlowClassificationDifferenceUsd}
        />
        <Figure
          label="Closing cash and bank accounts"
          current={now.cashFlow.closingCashUsd}
          previous={prior?.cashFlow.closingCashUsd}
        />
        <p className="text-xs text-muted-foreground">
          {now.cashFlow.sourceVoucherCount} vouchers have cash/bank lines in the selected period.
          {now.cashFlow.sampleTruncated ? " Showing the latest 250 only; totals include all vouchers." : ""}
        </p>
        <div className="max-h-[470px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">Voucher</th>
                <th className="p-2">Date</th>
                <th className="p-2 text-right">Cash delta USD</th>
                <th className="p-2">Provisional classification</th>
              </tr>
            </thead>
            <tbody>
              {now.cashFlow.sourceSample.map((v) => (
                <tr key={v.voucherId} className="border-b">
                  <td className="p-2">{v.voucherNumber}</td>
                  <td className="p-2">{v.bookedOn}</td>
                  <td className="p-2 text-right tabular-nums">{number(v.changeUsd)}</td>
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
