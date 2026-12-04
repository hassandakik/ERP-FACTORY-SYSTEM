import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StockEntryWorker } from "./derived";
import type { BaleDetail } from "./types";
import { formatDailyNum, formatHistoryDateTime } from "./utils";
import { StockEntryHistoryEditableDateCell } from "./EditableDateCell";

interface DetailedHistoryTableProps {
  isLoading: boolean;
  allBales: BaleDetail[];
  workers: StockEntryWorker[];
  editingDateKey: string | null;
  setEditingDateKey: (key: string | null) => void;
  formatDisplayDate: (date: string) => string;
  onUpdateDate: (baleId: number, stockEntryDate: string) => void;
  onAssignWorker: (baleId: number, workerId: number) => void;
}

export function DetailedHistoryTable({
  isLoading,
  allBales,
  workers,
  editingDateKey,
  setEditingDateKey,
  formatDisplayDate,
  onUpdateDate,
  onAssignWorker,
}: DetailedHistoryTableProps) {
  // A large history can contain thousands of bales. Mounting a Radix Select and
  // every worker option for each row creates a huge hidden DOM and stalls painting.
  // Keep all references searchable in the browser, but mount only the active editor.
  const [activeWorkerBaleId, setActiveWorkerBaleId] = useState<number | null>(null);
  const activeWorkers = useMemo(() => workers.filter((worker) => worker.active), [workers]);
  const activeWorkerIds = useMemo(() => new Set(activeWorkers.map((worker) => worker.id)), [activeWorkers]);

  function closeWorkerPicker(baleId: number) {
    setActiveWorkerBaleId((current) => (current === baleId ? null : current));
    requestAnimationFrame(() => {
      document.getElementById(`stock-history-worker-${baleId}`)?.focus({ preventScroll: true });
    });
  }

  return (
    <div className="rounded-xl border overflow-hidden">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-30 bg-muted border-b-2 border-border/60">
          <tr className="text-left">
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Reference</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Date</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Location</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Worker</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Product</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Article</th>
            <th className="px-3 py-2.5 text-right text-xs font-semibold text-muted-foreground tracking-wide">
              Weight (kg)
            </th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Status</th>
            <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Finalized At</th>
          </tr>
        </thead>
        <tbody>
          {isLoading && (
            <tr>
              <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && allBales.length === 0 && (
            <tr>
              <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                No bales found for the selected filters.
              </td>
            </tr>
          )}
          {allBales.map((bale, index) => (
            <tr
              key={bale.id}
              className={`border-t ${index % 2 === 1 ? "bg-muted/20" : ""}`}
              data-testid={`row-bale-${bale.id}`}
            >
              <td className="px-3 py-1.5 font-mono text-xs">{bale.referenceNumber}</td>
              <td className="px-3 py-1.5">
                <StockEntryHistoryEditableDateCell
                  dateStr={bale.stockEntryDate || ""}
                  editKey={`bale-${bale.id}`}
                  onSave={(newDate) => onUpdateDate(bale.id, newDate)}
                  editingDateKey={editingDateKey}
                  setEditingDateKey={setEditingDateKey}
                  formatDisplayDate={formatDisplayDate}
                />
              </td>
              <td className="px-3 py-1.5">{bale.locationName}</td>
              <td className="px-3 py-1.5">
                {activeWorkerBaleId === bale.id ? (
                  <Select
                    open
                    value={bale.workerId != null ? String(bale.workerId) : ""}
                    onOpenChange={(open) => {
                      if (!open) closeWorkerPicker(bale.id);
                    }}
                    onValueChange={(value) => {
                      const workerId = Number(value);
                      if (Number.isInteger(workerId) && workerId > 0 && workerId !== bale.workerId) {
                        onAssignWorker(bale.id, workerId);
                      }
                      closeWorkerPicker(bale.id);
                    }}
                  >
                    <SelectTrigger
                      className="h-7 min-w-32 text-xs"
                      aria-label={`Change assigned name for ${bale.referenceNumber}`}
                      data-testid={`select-assign-worker-bale-${bale.id}`}
                    >
                      <SelectValue placeholder={bale.workerName || "Unassigned"} />
                    </SelectTrigger>
                    <SelectContent>
                      {bale.workerId != null && !activeWorkerIds.has(bale.workerId) && (
                        <SelectItem value={String(bale.workerId)} disabled>
                          {bale.workerName || "Inactive worker"}
                        </SelectItem>
                      )}
                      {activeWorkers.map((worker) => (
                        <SelectItem key={worker.id} value={String(worker.id)}>
                          {worker.fullName || worker.full_name || worker.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <button
                    type="button"
                    id={`stock-history-worker-${bale.id}`}
                    className="flex h-7 w-full min-w-32 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-xs focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Change assigned name for ${bale.referenceNumber}`}
                    aria-haspopup="listbox"
                    data-testid={`select-assign-worker-bale-${bale.id}`}
                    onClick={() => setActiveWorkerBaleId(bale.id)}
                  >
                    <span className="truncate">{bale.workerName || "Unassigned"}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                  </button>
                )}
              </td>
              <td className="px-3 py-1.5">{bale.productName || "—"}</td>
              <td className="px-3 py-1.5 text-muted-foreground text-xs">{bale.articleCode || "—"}</td>
              <td className="px-3 py-1.5 text-right">{formatDailyNum(parseFloat(bale.weightKg || "0"))}</td>
              <td className="px-3 py-1.5">
                <StatusBadge
                  status={bale.status}
                  label={bale.status}
                  showIcon={false}
                  className="px-1.5 py-0.5 text-[11px]"
                />
              </td>
              <td className="px-3 py-1.5 text-muted-foreground text-xs">{formatHistoryDateTime(bale.finalizedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
