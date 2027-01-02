import { StatusBadge } from "@/components/StatusBadge";
import { DataTable } from "@/components/ui/data-table";
import { HistoryWorkerPicker } from "./HistoryWorkerPicker";
import type { StockEntryWorker } from "./derived";
import type { BaleDetail } from "./types";
import { formatDailyNum, formatHistoryDateTime } from "./utils";
import { StockEntryHistoryEditableDateCell } from "./EditableDateCell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <DataTable
      wrapperClassName="rounded-xl"
      loading={isLoading}
      error={failed}
      emptyMessage={t("stock-items.noBalesFoundFor")}
      rows={allBales}
      rowKey={(bale) => bale.id}
      rowProps={(bale, index) => ({
        className: index % 2 === 1 ? "bg-muted/20" : "",
        "data-testid": `row-bale-${bale.id}`,
      })}
      columns={[
        {
          id: "reference",
          header: t("stock-items.reference"),
          phone: "title",
          className: "py-1.5 font-mono text-xs",
          cell: (bale) => bale.referenceNumber,
        },
        {
          id: "date",
          header: t("stock-items.date"),
          className: "py-1.5",
          cell: (bale) => (
            <StockEntryHistoryEditableDateCell
              entry={bale}
              editKey={`bale-${bale.id}`}
              onSave={(newDate) => onUpdateDate(bale.id, newDate)}
              editingDateKey={editingDateKey}
              setEditingDateKey={setEditingDateKey}
              formatDisplayDate={formatDisplayDate}
            />
          ),
        },
        { id: "location", header: t("stock-items.location2"), className: "py-1.5", value: (bale) => bale.locationName },
        {
          id: "worker",
          header: t("stock-items.worker"),
          className: "py-1.5",
          cell: (bale) => <BaleWorkerPicker workers={workers} bale={bale} onAssignWorker={onAssignWorker} />,
        },
        { id: "product", header: t("stock-items.product"), className: "py-1.5", value: (bale) => bale.productName },
        {
          id: "article",
          header: t("stock-items.article"),
          className: "py-1.5 text-muted-foreground text-xs",
          value: (bale) => bale.articleCode,
        },
        {
          id: "weight",
          header: t("stock-items.weightKg"),
          numeric: true,
          className: "py-1.5",
          cell: (bale) => formatDailyNum(parseFloat(bale.weightKg || "0")),
        },
        {
          id: "status",
          header: t("stock-items.status"),
          className: "py-1.5",
          cell: baleStatusBadge,
        },
        {
          id: "finalized",
          header: t("stock-items.finalizedAt"),
          className: "py-1.5 text-muted-foreground text-xs",
          cell: (bale) => formatHistoryDateTime(bale.finalizedAt),
        },
      ]}
    />
  );
}

function BaleWorkerPicker({
  workers,
  bale,
  onAssignWorker,
}: {
  workers: StockEntryWorker[];
  bale: BaleDetail;
  onAssignWorker: (baleId: number, workerId: number) => void;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  if (bale.id < 0) return <span>{bale.workerName ?? "—"}</span>;
  return (
    <HistoryWorkerPicker
      workers={workers}
      workerId={bale.workerId}
      workerName={bale.workerName}
      placeholder={t("stock-items.unassigned")}
      label={t("stock-items.changeAssignedNameFor", { referenceNumber: bale.referenceNumber })}
      testId={`select-assign-worker-bale-${bale.id}`}
      className="h-7 w-full min-w-32 text-xs"
      onAssign={(workerId) => onAssignWorker(bale.id, workerId)}
    />
  );
}

function baleStatusBadge({ status }: BaleDetail) {
  return <StatusBadge status={status} label={status} showIcon={false} className="px-1.5 py-0.5 text-[11px]" />;
}
