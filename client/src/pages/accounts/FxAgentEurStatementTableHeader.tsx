// Extracted from ./FxAgentEurStatement.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { useFxAgentEurStatementModel } from "./useFxAgentEurStatementModel";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function FxAgentEurStatementTableHeader({
  recordChanges,
  allSelected,
  selectable,
  setSelectedIds,
  hideBalances,
  renderHeader,
}: {
  recordChanges: ExistingRecordChangeAccess;
  allSelected: boolean;
  selectable: ReturnType<typeof useFxAgentEurStatementModel>["selectable"];
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  hideBalances: boolean;
  renderHeader: (field: "date" | "particulars" | "type" | "notes", surface: "desktop" | "mobile") => React.ReactNode;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <TableHeader className="sticky top-0 z-10 bg-background">
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="w-[40px]">
          {!recordChanges.allowed && <span className="sr-only">{t("accounts.selectLabel")}</span>}
          {recordChanges.allowed && (
            <Checkbox
              aria-label={t("accounts.selectAllEurPayments")}
              checked={allSelected}
              disabled={selectable.length === 0}
              onCheckedChange={() => setSelectedIds(allSelected ? new Set() : new Set(selectable.map((op) => op.id)))}
              data-testid="fx-agent-eur-select-all"
            />
          )}
        </TableHead>
        <TableHead className="w-[110px] text-xs uppercase">{renderHeader("date", "desktop")}</TableHead>
        <TableHead className="text-xs uppercase">
          <div className="flex items-center gap-1">
            {renderHeader("particulars", "desktop")}
            {renderHeader("type", "desktop")}
          </div>
        </TableHead>
        <TableHead className="text-xs uppercase">{renderHeader("notes", "desktop")}</TableHead>
        {!hideBalances && <TableHead className="text-end text-xs uppercase">{t("accounts.debit")}</TableHead>}
        {!hideBalances && <TableHead className="text-end text-xs uppercase">{t("accounts.credit")}</TableHead>}
        {!hideBalances && <TableHead className="text-end text-xs uppercase">{t("accounts.balance")}</TableHead>}
      </TableRow>
    </TableHeader>
  );
}
