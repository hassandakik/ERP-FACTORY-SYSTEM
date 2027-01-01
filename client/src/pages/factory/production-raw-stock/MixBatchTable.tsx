// The desktop list of mix batches: each batch, the "show all" button and the combined totals.
import { recordedMixBatchCost } from "@/lib/recordedMixBatchCost";
import { formatNumber, formatQuantity, formatUsd } from "@/lib/format";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import type { MixBatchListProps, MixBatchRow } from "./MixBatchListTypes";
import { MixBatchRowActions } from "./MixBatchRowActions";

type MixBatchTotalsValues = { sumTotal: number; sumUsed: number; sumRemaining: number; blendedCost: number };

interface MixBatchTableProps extends Pick<
  MixBatchListProps,
  "onViewDetail" | "onEdit" | "onDelete" | "formatDisplayDate"
> {
  visibleMixBatches: MixBatchRow[];
  matchingBatches: MixBatchRow[];
  showAllMixBatches: boolean;
  setShowAllMixBatches: (show: boolean) => void;
  recordChanges: ExistingRecordChangeAccess;
  recordChangeReason: string | undefined;
  previewCount: number;
  batchCount: number;
  totals: MixBatchTotalsValues;
}

export function MixBatchTable(props: MixBatchTableProps) {
  const { onViewDetail, onEdit, onDelete, recordChanges, recordChangeReason, formatDisplayDate } = props;
  const { t } = useModuleTranslation(factoryRawCatalog);
  const openDetail = (batch: MixBatchRow) => ({ onClick: () => onViewDetail(batch) });
  const columns: DataTableColumn<MixBatchRow>[] = [
    {
      id: "batchCode",
      header: t("factory-raw.batchCode2"),
      headerClassName: "min-w-40",
      className: "font-mono font-medium text-sm cursor-pointer hover:underline text-primary",
      cellProps: (batch) => ({ ...openDetail(batch), "data-testid": `link-mix-batch-detail-${batch.id}` }),
      cell: (batch) => batch.batchCode,
    },
    {
      id: "name",
      header: t("factory-raw.name"),
      className: "text-sm cursor-pointer hover:underline",
      cellProps: openDetail,
      cell: (batch) => batch.name || <span className="text-muted-foreground">—</span>,
    },
    {
      id: "date",
      header: t("factory-raw.date"),
      headerClassName: "min-w-32",
      className: "text-sm text-muted-foreground",
      cell: (batch) => formatDisplayDate(batch.batchDate || batch.createdAt),
    },
    {
      id: "totalKg",
      header: t("factory-raw.totalKg"),
      align: "end",
      headerClassName: "min-w-32",
      className: "font-mono text-sm",
      cell: (batch) => formatNumber(parseFloat(batch.totalWeightKg) || 0),
    },
    {
      id: "costPerKg",
      header: t("factory-raw.recordedCostKg"),
      align: "end",
      headerClassName: "min-w-36",
      className: "font-mono text-sm",
      cell: (batch) => `${formatUsd(recordedMixBatchCost(batch).costPerKg, 4)}/kg`,
    },
    {
      id: "actions",
      header: "",
      label: t("factory-raw.actions"),
      headerClassName: "min-w-20",
      cell: (batch) => <MixBatchRowActions {...{ onEdit, batch, recordChanges, recordChangeReason, onDelete }} />,
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={props.visibleMixBatches}
      rowKey={(batch) => batch.id}
      rowProps={(batch) => ({
        className: "even:bg-muted/15 transition-colors hover:bg-primary/5",
        "data-testid": `row-mix-batch-${batch.id}`,
      })}
      emptyMessage="" // The list says so above, once for every screen size.
      footerRows={<MixBatchFooterRows {...props} />}
      mobileLayout="scroll"
      className={BLUE_HEAD_CLASS}
      wrapperClassName="rounded-none border-0"
    />
  );
}

function MixBatchFooterRows({
  matchingBatches,
  showAllMixBatches,
  setShowAllMixBatches,
  previewCount,
  batchCount,
  totals,
}: MixBatchTableProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const moreCount = matchingBatches.length - previewCount;
  return (
    <>
      {moreCount > 0 && (
        <tr className="bg-background">
          <td colSpan={6} className="py-2 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAllMixBatches(!showAllMixBatches)}
              data-testid="button-toggle-show-all-batches"
              className="text-muted-foreground"
            >
              {showAllMixBatches
                ? t("factory-raw.showLess")
                : t("factory-raw.showAllBatchesHidden", {
                    count: String(matchingBatches.length),
                    value: String(moreCount),
                  })}
            </Button>
          </td>
        </tr>
      )}
      <TableRow className="border-t-2 bg-muted hover:bg-transparent">
        <TableCell colSpan={3} className="px-4 py-3 text-sm font-semibold text-foreground">
          {t("factory-raw.combinedTotal")}
          <div className="text-xs text-muted-foreground font-normal mt-0.5">
            {tNode("factory-raw.batchesUsedRemaining", {
              count: batchCount,
              sumUsed: formatQuantity(totals.sumUsed),
              sumRemaining: formatQuantity(totals.sumRemaining),
            })}
          </div>
        </TableCell>
        <TableCell className="px-4 py-3 text-end font-mono font-semibold text-sm" data-testid="text-mix-summary-total">
          {formatQuantity(totals.sumTotal)}
        </TableCell>
        <TableCell className="px-4 py-3 text-end font-mono font-semibold text-sm" data-testid="text-mix-summary-cost">
          {formatUsd(totals.blendedCost, 4)}/kg
        </TableCell>
        <TableCell />
      </TableRow>
    </>
  );
}
