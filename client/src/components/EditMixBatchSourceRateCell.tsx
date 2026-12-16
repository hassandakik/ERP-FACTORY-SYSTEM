import { TableCell } from "@/components/ui/table";
import { ViewUsd } from "@/components/ViewUsd";
import type { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";

type State = ReturnType<typeof useEditMixBatchDialogState>;

export function EditMixBatchSourceRateCell({
  sel,
  historicalSourcesLocked,
  originalSupplierRates,
}: Pick<State, "historicalSourcesLocked" | "originalSupplierRates"> & { sel: State["selectedSources"][number] }) {
  const recordedRate = originalSupplierRates.get(sel.sourceId);
  return (
    <TableCell className="text-end">
      {sel.type === "supplier" ? (
        <div className="text-end">
          <span
            className="font-mono text-xs text-muted-foreground"
            data-testid={`text-cost-per-kg-${sel.type}-${sel.sourceId}`}
            title={
              historicalSourcesLocked
                ? "Recorded weighted-average supplier rate at the time of the mix"
                : "Current supplier rate, used only for an edit estimate"
            }
          >
            <ViewUsd value={sel.costPerKg} precision={4} />
          </span>
          {!historicalSourcesLocked && recordedRate !== undefined && (
            <div
              className="text-[11px] text-muted-foreground"
              title="Saved weighted-average supplier cost in this batch"
            >
              Recorded: <ViewUsd value={recordedRate} precision={4} />
            </div>
          )}
        </div>
      ) : (
        <span
          className="font-mono text-xs text-muted-foreground"
          title="Recorded cost of the upstream batch. Only its source/weight can be changed."
          data-testid={`text-cost-per-kg-${sel.type}-${sel.sourceId}`}
        >
          <ViewUsd value={sel.costPerKg} precision={4} />
        </span>
      )}
    </TableCell>
  );
}
