// Extracted from ./SmartTransferGeneratorDialogSection.tsx
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { formatFixed, formatNumber, formatQuantity } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { classificationBadge, useSmartTransferGeneratorDialogState } from "./useSmartTransferGeneratorDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferText, stockTransferCatalog } from "@/i18n/catalog/stock-transfer";
import { type SmartPreviewLine } from "@/components/stock-transfer/smartTransferGeneratorTypes";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

const SUGGESTED_FIELD = {
  min: "0",
  step: "1",
  get "aria-label"() {
    return stockTransferText("stock-transfer.suggested");
  },
} as const;

type SmartTransferState = ReturnType<typeof useSmartTransferGeneratorDialogState>;

/** A column of whole pieces. */
const pieces = (
  id: string,
  header: string,
  count: (line: SmartPreviewLine) => number
): DataTableColumn<SmartPreviewLine> => ({
  id,
  header,
  numeric: true,
  className: "font-mono",
  cell: (line) => formatFixed(count(line), 0),
});

type LinesTableProps = Pick<
  SmartTransferState,
  | "expandedLineIds"
  | "getInventory"
  | "lines"
  | "setExpandedLineIds"
  | "setLines"
  | "sourceLocationIds"
  | "sourceNameById"
  | "updateLineQuantity"
  | "updateLineSource"
>;

/** The suggested transfer lines, each with its own source, quantity and explanation. */
export function SmartTransferLinesTable({
  expandedLineIds,
  getInventory,
  lines,
  setExpandedLineIds,
  setLines,
  sourceLocationIds,
  sourceNameById,
  updateLineQuantity,
  updateLineSource,
}: LinesTableProps) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <DataTable
      rows={lines}
      rowKey={(line) => line.clientId}
      emptyMessage={t("stock-transfer.noSuggestedLinesAdjust")}
      renderRowDetail={(line) => (expandedLineIds.has(line.clientId) ? <TransferLineExplanation line={line} /> : null)}
      columns={[
        {
          id: "details",
          header: "",
          label: t("stock-transfer.details"),
          width: "2.25rem",
          phone: "actions",
          cell: (line) => (
            <ExpandLineButton line={line} expandedLineIds={expandedLineIds} setExpandedLineIds={setExpandedLineIds} />
          ),
        },
        {
          id: "item",
          header: t("stock-transfer.item"),
          headerClassName: "min-w-[190px]",
          phone: "title",
          cell: (line) => (
            <div className="space-y-1">
              <p className="font-medium">{line.stockItemName}</p>
              <TransferLineBadges line={line} />
            </div>
          ),
        },
        {
          id: "source",
          header: t("stock-transfer.source"),
          headerClassName: "min-w-[150px]",
          cell: (line) => (
            <LineSourceSelect {...{ line, getInventory, sourceLocationIds, sourceNameById, updateLineSource }} />
          ),
        },
        pieces("available", t("stock-transfer.available"), (line) => line.availableAtSource),
        pieces("sent", t("stock-transfer.last2Sent"), (line) => line.olderTransferQty + line.newerTransferQty),
        pieces("sold", t("stock-transfer.soldSince"), (line) => line.totalSalesSinceOlderTransfer),
        pieces("destination", t("stock-transfer.destOtw"), (line) => line.effectiveDestinationStock),
        {
          id: "suggested",
          header: t("stock-transfer.suggested"),
          align: "end",
          headerClassName: "w-28",
          cell: (line) => <SuggestedQuantityInput line={line} updateLineQuantity={updateLineQuantity} />,
        },
        {
          id: "remove",
          header: "",
          label: t("stock-transfer.actions"),
          phone: "actions",
          cell: (line) => <RemoveLineButton line={line} setLines={setLines} />,
        },
      ]}
    />
  );
}

/** Opens and closes the explanation under a line. */
function ExpandLineButton({
  line,
  expandedLineIds,
  setExpandedLineIds,
}: Pick<SmartTransferState, "expandedLineIds" | "setExpandedLineIds"> & { line: SmartPreviewLine }) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <Button
      aria-label={t("stock-transfer.details")}
      type="button"
      variant="ghost"
      size="icon"
      className="h-7 w-7"
      onClick={() =>
        setExpandedLineIds((current) => {
          const next = new Set(current);
          next.has(line.clientId) ? next.delete(line.clientId) : next.add(line.clientId);
          return next;
        })
      }
    >
      {expandedLineIds.has(line.clientId) ? (
        <ChevronDown className="h-4 w-4" />
      ) : (
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
      )}
    </Button>
  );
}

/** Where the line is taken from; locations without stock cannot be picked. */
function LineSourceSelect({
  line,
  getInventory,
  sourceLocationIds,
  sourceNameById,
  updateLineSource,
}: Pick<SmartTransferState, "getInventory" | "sourceLocationIds" | "sourceNameById" | "updateLineSource"> & {
  line: SmartPreviewLine;
}) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <Select
      value={line.sourceLocationId.toString()}
      onValueChange={(value) => updateLineSource(line.clientId, Number(value))}
    >
      <SelectTrigger aria-label={t("stock-transfer.source")} className="h-8">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sourceLocationIds.map((sourceId) => {
          const inventory = getInventory(line.stockItemId, sourceId);
          return (
            <SelectItem key={sourceId} value={sourceId.toString()} disabled={inventory.available <= 0}>
              {sourceNameById.get(sourceId)} ({inventory.available})
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/** Why the generator suggested this quantity. */
function TransferLineExplanation({ line }: { line: SmartPreviewLine }) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <div className="grid gap-3 py-2 text-xs md:grid-cols-4">
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.olderTransfer")}</span>{" "}
        {formatFixed(line.olderTransferQty, 0)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.newerTransfer")}</span>{" "}
        {formatFixed(line.newerTransferQty, 0)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.olderSellThrough")}</span>{" "}
        {formatQuantity(line.olderSellThroughPercentage, 1)}%
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.newerSellThrough")}</span>{" "}
        {formatQuantity(line.newerSellThroughPercentage, 1)}%
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.latestSalesDay")}</span>{" "}
        {formatNumber(line.latestSalesPerDay)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.calculatedNeed")}</span>{" "}
        {formatFixed(line.calculatedNeed, 0)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("stock-transfer.confidence")}</span>{" "}
        {formatFixed(line.confidence * 100, 0)}%
      </div>
      <p className="md:col-span-4 text-muted-foreground">{line.reason}</p>
    </div>
  );
}

function TransferLineBadges({ line }: { line: SmartPreviewLine }) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{line.stockItemCode}</span>
      <Badge variant="outline" className={cn("text-[11px]", classificationBadge(line.classification))}>
        {line.classificationLabel}
      </Badge>
      {line.manual && (
        <Badge variant="secondary" className="text-[11px]">
          {t("stock-transfer.manual")}
        </Badge>
      )}
    </div>
  );
}

function SuggestedQuantityInput({
  line,
  updateLineQuantity,
}: Pick<SmartTransferState, "updateLineQuantity"> & { line: SmartPreviewLine }) {
  return (
    <NumericInput
      className="h-8 text-end font-mono"
      {...SUGGESTED_FIELD}
      value={line.suggestedQuantity}
      onChange={(event) => updateLineQuantity(line.clientId, event.target.value)}
    />
  );
}

function RemoveLineButton({ line, setLines }: Pick<SmartTransferState, "setLines"> & { line: SmartPreviewLine }) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <Button
      aria-label={t("stock-transfer.remove")}
      type="button"
      variant="ghost"
      size="icon"
      className="h-8 w-8 text-destructive"
      onClick={() => setLines((current) => current.filter((candidate) => candidate.clientId !== line.clientId))}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
