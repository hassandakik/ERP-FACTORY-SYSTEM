// Extracted from ./CashBankReconciliation.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Statement } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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
  return (
    <Card>
      <CardHeader>
        <CardTitle>3. Imported statements</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {statements.isError && <p className="text-destructive text-sm">{(statements.error as Error).message}</p>}
        {!statements.data?.length && (
          <p className="text-sm text-muted-foreground">No statements imported for this account.</p>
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
