// Extracted from ./FxAgentEurStatement.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import type { EurStatement } from "@/pages/accounts/fxEurStatementUrlTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function FxAgentEurOpeningBalanceRow({
  hideBalances,
  format,
  data,
}: {
  hideBalances: boolean;
  format: (amount: string) => string;
  data: EurStatement;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <TableRow className="bg-accent/20" data-testid="fx-agent-eur-opening">
      <TableCell />
      <TableCell colSpan={3} className="font-semibold text-sm">
        {t("accounts.openingBalance")}
      </TableCell>
      {!hideBalances && (
        <>
          <TableCell />
          <TableCell />
          <TableCell className="text-end font-mono font-semibold">{format(data.openingEur)}</TableCell>
        </>
      )}
    </TableRow>
  );
}
