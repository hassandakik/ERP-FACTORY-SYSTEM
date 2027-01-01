// Extracted from ./BulkAdvanceDialog.tsx
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { DataTable } from "@/components/ui/data-table";
import { type AdvancesModel, type AmountDueRecord, toggleWorker, workerColumns } from "./bulkAdvanceColumns";

export function BulkAdvanceWorkerAmountsTable({
  setBulkSelected,
  workers,
  bulkSelected,
  amountDue,
  bulkAmounts,
  setBulkAmounts,
}: {
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
  workers: {
    bulkAmounts: AdvancesModel["bulkAmounts"];
    bulkForm: AdvancesModel["bulkForm"];
    bulkMutation: AdvancesModel["bulkMutation"];
    bulkOpen: AdvancesModel["bulkOpen"];
    bulkSelected: AdvancesModel["bulkSelected"];
    cashAccounts: AdvancesModel["cashAccounts"];
    setBulkAmounts: AdvancesModel["setBulkAmounts"];
    setBulkForm: AdvancesModel["setBulkForm"];
    setBulkOpen: AdvancesModel["setBulkOpen"];
    setBulkSelected: AdvancesModel["setBulkSelected"];
    workers: AdvancesModel["workers"];
  }["workers"];
  bulkSelected: Set<number>;
  amountDue: AmountDueRecord;
  bulkAmounts: Record<number, string>;
  setBulkAmounts: Dispatch<SetStateAction<Record<number, string>>>;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="space-y-2">
      <WorkersAmountsSection setBulkSelected={setBulkSelected} workers={workers} />
      <DataTable
        columns={workerColumns({ t, fmt, amountDue, bulkAmounts, bulkSelected, setBulkAmounts, setBulkSelected })}
        rows={workers || []}
        rowKey={(w) => w.id}
        onRowClick={(w) => toggleWorker(setBulkSelected, w.id)}
        rowProps={(w) => ({
          className: `hover-elevate ${bulkSelected.has(w.id) ? "bg-primary/5" : ""}`,
          "data-testid": `row-bulk-worker-${w.id}`,
        })}
        emptyMessage={t("factory-payroll.noWorkersFound")}
      />
      {bulkSelected.size > 0 && (
        <p className="text-xs text-muted-foreground text-end">
          {Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length}{" "}
          {t("factory-payroll.workerSWithValid")}{" "}
          {fmt(Array.from(bulkSelected).reduce((s: number, wid) => s + parseFloat(bulkAmounts[wid] || "0"), 0))}
        </p>
      )}
    </div>
  );
}

function WorkersAmountsSection({
  setBulkSelected,
  workers,
}: {
  setBulkSelected: Dispatch<SetStateAction<Set<number>>>;
  workers: {
    bulkAmounts: AdvancesModel["bulkAmounts"];
    bulkForm: AdvancesModel["bulkForm"];
    bulkMutation: AdvancesModel["bulkMutation"];
    bulkOpen: AdvancesModel["bulkOpen"];
    bulkSelected: AdvancesModel["bulkSelected"];
    cashAccounts: AdvancesModel["cashAccounts"];
    setBulkAmounts: AdvancesModel["setBulkAmounts"];
    setBulkForm: AdvancesModel["setBulkForm"];
    setBulkOpen: AdvancesModel["setBulkOpen"];
    setBulkSelected: AdvancesModel["setBulkSelected"];
    workers: AdvancesModel["workers"];
  }["workers"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex items-center justify-between">
      <Label>{t("factory-payroll.workersAmounts")}</Label>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setBulkSelected(new Set((workers || []).map((w) => w.id)))}
          data-testid="button-bulk-select-all"
        >
          {t("factory-payroll.selectAll")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setBulkSelected(new Set())}
          data-testid="button-bulk-deselect-all"
        >
          {t("factory-payroll.clear")}
        </Button>
      </div>
    </div>
  );
}
