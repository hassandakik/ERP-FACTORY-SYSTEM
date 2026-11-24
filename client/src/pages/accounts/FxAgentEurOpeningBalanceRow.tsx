// Extracted from ./FxAgentEurStatement.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import type { EurStatement } from "@/pages/accounts/fxEurStatementUrlTypes";

export function FxAgentEurOpeningBalanceRow({
  hideBalances,
  format,
  data,
}: {
  hideBalances: boolean;
  format: (amount: string) => string;
  data: EurStatement;
}) {
  return (
    <TableRow className="bg-accent/20" data-testid="fx-agent-eur-opening">
      <TableCell />
      <TableCell colSpan={3} className="font-semibold text-sm">
        Opening Balance
      </TableCell>
      {!hideBalances && (
        <>
          <TableCell />
          <TableCell />
          <TableCell className="text-right font-mono font-semibold">{format(data.openingEur)}</TableCell>
        </>
      )}
    </TableRow>
  );
}
