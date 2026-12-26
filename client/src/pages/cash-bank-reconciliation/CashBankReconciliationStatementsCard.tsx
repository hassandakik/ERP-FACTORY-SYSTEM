// Extracted from ./CashBankReconciliation.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Statement } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";

export function CashBankReconciliationStatementsCard({
  statements,
  statementId,
  setStatementId,
  setSelectedLine,
  setSelectedEntry,
}: {
  statements: UseQueryResult<Statement[], Error>;
  statementId: number | null;
  setStatementId: Dispatch<SetStateAction<number | null>>;
  setSelectedLine: Dispatch<SetStateAction<number | null>>;
  setSelectedEntry: Dispatch<SetStateAction<number | null>>;
}) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cash-bank-reconciliation.n3ImportedStatements")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {statements.isError && (
          <p className="text-destructive text-sm">
            {(statements.error as Error).message} <ErrorHelpButton />
          </p>
        )}
        {!statements.data?.length && (
          <p className="text-sm text-muted-foreground">{t("cash-bank-reconciliation.noStatementsImported")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {(statements.data ?? []).map((row) => (
            <Button
              key={row.id}
              variant={statementId === Number(row.id) ? "default" : "outline"}
              onClick={() => {
                setStatementId(Number(row.id));
                setSelectedLine(null);
                setSelectedEntry(null);
              }}
            >
              #{row.id} · {row.period_end} · {row.currency}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
