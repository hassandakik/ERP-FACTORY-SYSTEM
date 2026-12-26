// Extracted from ./AdvancesPanel.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factoryadvancestab/types";
import type { useAdvancesPanelState } from "./useAdvancesPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function AdvancesBulkSelectionBar({
  selectedIds,
  setSelectedIds,
  canChangeExistingRecords,
  cashAccounts,
  bulkCashAccountId,
  setBulkCashAccountId,
  bulkUpdateCashAccountMutation,
}: {
  selectedIds: Set<number>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  canChangeExistingRecords: boolean;
  cashAccounts: CashAccount[] | undefined;
  bulkCashAccountId: string;
  setBulkCashAccountId: Dispatch<SetStateAction<string>>;
  bulkUpdateCashAccountMutation: ReturnType<typeof useAdvancesPanelState>["bulkUpdateCashAccountMutation"];
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/60 px-4 py-3">
      <span className="text-sm font-medium">
        {tNode("factory-payroll.advancesSelected", { count: selectedIds.size })}
      </span>
      <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())} data-testid="button-clear-selection">
        {t("factory-payroll.clear")}
      </Button>
      {canChangeExistingRecords && (
        <div className="flex items-center gap-2 ms-auto flex-wrap">
          <UnifiedAccountPicker
            options={(cashAccounts || []).map((a) => ({ value: String(a.id), name: a.name }))}
            value={bulkCashAccountId}
            onChange={setBulkCashAccountId}
            placeholder={t("factory-payroll.selectCashAccount")}
            testId={"select-bulk-cash-account"}
            className="w-52"
          />
          <Button
            onClick={() => bulkUpdateCashAccountMutation.mutate()}
            disabled={!bulkCashAccountId || bulkUpdateCashAccountMutation.isPending}
            data-testid="button-bulk-update-cash-account"
          >
            {bulkUpdateCashAccountMutation.isPending && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
            {t("factory-payroll.updateCashAccount")}
          </Button>
        </div>
      )}
    </div>
  );
}
