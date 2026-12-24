import { StatusBadge } from "@/components/StatusBadge";
import { DataTable } from "@/components/ui/data-table";
import { HistoryWorkerPicker } from "./HistoryWorkerPicker";
import type { StockEntryWorker } from "./derived";
import type { BaleDetail } from "./types";
import { formatDailyNum, formatHistoryDateTime } from "./utils";
import { StockEntryHistoryEditableDateCell } from "./EditableDateCell";

interface DetailedHistoryTableProps {
  isLoading: boolean;
  /** Shown instead of the rows when the list could not be loaded. */
  failed: React.ReactNode;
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
  failed,
  allBales,
  workers,
  editingDateKey,
  setEditingDateKey,
  formatDisplayDate,
  onUpdateDate,
  onAssignWorker,
}: DetailedHistoryTableProps) {
  return (
    <DataTable
      wrapperClassName="rounded-xl"
      loading={isLoading}
      error={failed}
      emptyMessage="No bales found for the selected filters."
      rows={allBales}
      rowKey={(bale) => bale.id}
      rowProps={(bale, index) => ({
        className: index % 2 === 1 ? "bg-muted/20" : "",
        "data-testid": `row-bale-${bale.id}`,
      })}
      columns={[
        {
          id: "reference",
          header: "Reference",
          phone: "title",
          className: "py-1.5 font-mono text-xs",
          cell: (bale) => bale.referenceNumber,
        },
        {
          id: "date",
          header: "Date",
          className: "py-1.5",
          cell: (bale) => (
            <StockEntryHistoryEditableDateCell
              dateStr={bale.stockEntryDate || ""}
              editKey={`bale-${bale.id}`}
              onSave={(newDate) => onUpdateDate(bale.id, newDate)}
              editingDateKey={editingDateKey}
              setEditingDateKey={setEditingDateKey}
              formatDisplayDate={formatDisplayDate}
            />
          ),
        },
        { id: "location", header: "Location", className: "py-1.5", value: (bale) => bale.locationName },
        {
          id: "worker",
          header: "Worker",
          className: "py-1.5",
          cell: (bale) => (
            <HistoryWorkerPicker
              workers={workers}
              workerId={bale.workerId}
              workerName={bale.workerName}
              placeholder="Unassigned"
              label={`Change assigned name for ${bale.referenceNumber}`}
              testId={`select-assign-worker-bale-${bale.id}`}
              className="h-7 w-full min-w-32 text-xs"
              onAssign={(workerId) => onAssignWorker(bale.id, workerId)}
            />
          ),
        },
        { id: "product", header: "Product", className: "py-1.5", value: (bale) => bale.productName },
        {
          id: "article",
          header: "Article",
          className: "py-1.5 text-muted-foreground text-xs",
          value: (bale) => bale.articleCode,
        },
        {
          id: "weight",
          header: "Weight (kg)",
          numeric: true,
          className: "py-1.5",
          cell: (bale) => formatDailyNum(parseFloat(bale.weightKg || "0")),
        },
        {
          id: "status",
          header: "Status",
          className: "py-1.5",
          cell: baleStatusBadge,
        },
        {
          id: "finalized",
          header: "Finalized At",
          className: "py-1.5 text-muted-foreground text-xs",
          cell: (bale) => formatHistoryDateTime(bale.finalizedAt),
        },
      ]}
    />
  );
}

function baleStatusBadge({ status }: BaleDetail) {
  return <StatusBadge status={status} label={status} showIcon={false} className="px-1.5 py-0.5 text-[11px]" />;
}
