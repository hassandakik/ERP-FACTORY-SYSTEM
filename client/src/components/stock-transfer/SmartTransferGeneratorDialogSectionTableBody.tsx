// Extracted from ./SmartTransferGeneratorDialogSection.tsx
import { Fragment } from "react";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { formatFixed, formatNumber, formatQuantity } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { classificationBadge, useSmartTransferGeneratorDialogState } from "./useSmartTransferGeneratorDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferText, stockTransferCatalog } from "@/i18n/catalog/stock-transfer";
import { type SmartPreviewLine } from "@/components/stock-transfer/smartTransferGeneratorTypes";

const SUGGESTED_FIELD = {
  min: "0",
  step: "1",
  get "aria-label"() {
    return stockTransferText("stock-transfer.suggested");
  },
} as const;

export function SmartTransferGeneratorDialogSectionTableBody({
  expandedLineIds,
  getInventory,
  lines,
  setExpandedLineIds,
  setLines,
  sourceLocationIds,
  sourceNameById,
  updateLineQuantity,
  updateLineSource,
}: Pick<
  Pick<
    ReturnType<typeof useSmartTransferGeneratorDialogState>,
    | "addManualLine"
    | "editedShortfall"
    | "editedTotal"
    | "expandedLineIds"
    | "getInventory"
    | "lines"
    | "manualItemId"
    | "manualQuantity"
    | "manualSourceId"
    | "preview"
    | "setExpandedLineIds"
    | "setLines"
    | "setManualItemId"
    | "setManualQuantity"
    | "setManualSourceId"
    | "sourceLocationIds"
    | "sourceNameById"
    | "stockItems"
    | "target"
    | "updateLineQuantity"
    | "updateLineSource"
    | "validationErrors"
  >,
  | "expandedLineIds"
  | "getInventory"
  | "lines"
  | "setExpandedLineIds"
  | "setLines"
  | "sourceLocationIds"
  | "sourceNameById"
  | "updateLineQuantity"
  | "updateLineSource"
>) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <TableBody>
      {lines.map((line) => {
        const expanded = expandedLineIds.has(line.clientId);
        return (
          <Fragment key={line.clientId}>
            <TableRow>
              <TableCell>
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
                  {expanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                  )}
                </Button>
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p className="font-medium">{line.stockItemName}</p>
                  <TransferLineBadges line={line} />
                </div>
              </TableCell>
              <TableCell>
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
              </TableCell>
              <TableCell className="text-end font-mono">{formatFixed(line.availableAtSource, 0)}</TableCell>
              <TableCell className="text-end font-mono">
                {formatFixed(line.olderTransferQty + line.newerTransferQty, 0)}
              </TableCell>
              <TableCell className="text-end font-mono">{formatFixed(line.totalSalesSinceOlderTransfer, 0)}</TableCell>
              <TableCell className="text-end font-mono">{formatFixed(line.effectiveDestinationStock, 0)}</TableCell>
              <TableCell>
                <NumericInput
                  className="h-8 text-end font-mono"
                  {...SUGGESTED_FIELD}
                  value={line.suggestedQuantity}
                  onChange={(event) => updateLineQuantity(line.clientId, event.target.value)}
                />
              </TableCell>
              <TableCell>
                <Button
                  aria-label={t("stock-transfer.remove")}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive"
                  onClick={() =>
                    setLines((current) => current.filter((candidate) => candidate.clientId !== line.clientId))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
            {expanded && (
              <TableRow className="bg-muted/30">
                <TableCell></TableCell>
                <TableCell colSpan={8}>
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
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        );
      })}
      {lines.length === 0 && (
        <TableRow>
          <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
            {t("stock-transfer.noSuggestedLinesAdjust")}
          </TableCell>
        </TableRow>
      )}
    </TableBody>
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
