// Extracted from ./SmartTransferGeneratorDialog.tsx to keep that module under the source-size cap.
import { AlertCircle, Plus, Sparkles } from "lucide-react";
import { formatQuantity } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSmartTransferGeneratorDialogState } from "./useSmartTransferGeneratorDialogState";
import { SmartTransferGeneratorDialogSectionTableBody } from "./SmartTransferGeneratorDialogSectionTableBody";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferText, stockTransferCatalog, StockTransferMessage } from "@/i18n/catalog/stock-transfer";

const DETAILS_HEADING = (
  <span className="sr-only">
    <StockTransferMessage k="stock-transfer.details" />
  </span>
);
const ACTIONS_HEADING = (
  <span className="sr-only">
    <StockTransferMessage k="stock-transfer.actions" />
  </span>
);

const QUANTITY_FIELD = {
  min: "1",
  step: "1",
  get "aria-label"() {
    return stockTransferText("stock-transfer.quantity");
  },
} as const;

export function SmartTransferGeneratorDialogSection({
  addManualLine,
  editedShortfall,
  editedTotal,
  expandedLineIds,
  getInventory,
  lines,
  manualItemId,
  manualQuantity,
  manualSourceId,
  preview,
  setExpandedLineIds,
  setLines,
  setManualItemId,
  setManualQuantity,
  setManualSourceId,
  sourceLocationIds,
  sourceNameById,
  stockItems,
  target,
  updateLineQuantity,
  updateLineSource,
  validationErrors,
}: Pick<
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
>) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  return (
    <div className="flex min-h-0 flex-col overflow-hidden">
      {!preview ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
          <Sparkles className="mb-4 h-12 w-12 opacity-40" />
          <p className="font-medium text-foreground">{t("stock-transfer.chooseDestination")}</p>
          <p className="mt-1 max-w-lg text-sm">{t("stock-transfer.generatorReturn")}</p>
        </div>
      ) : (
        <>
          <div className="border-b p-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{t("stock-transfer.requested")}</p>
                <p className="text-xl font-semibold">{formatQuantity(target, 0)}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{t("stock-transfer.previewTotal")}</p>
                <p className="text-xl font-semibold">{formatQuantity(editedTotal, 0)}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{t("stock-transfer.shortfall")}</p>
                <p className={cn("text-xl font-semibold", editedShortfall > 0 && "text-warning-soft-foreground")}>
                  {formatQuantity(editedShortfall, 0)}
                </p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{t("stock-transfer.suggestedLines")}</p>
                <p className="text-xl font-semibold">{lines.length}</p>
              </div>
            </div>

            {(preview.warnings.length > 0 || validationErrors.length > 0) && (
              <div className="mt-3 space-y-2">
                {[...preview.warnings, ...validationErrors].map((warning, index) => (
                  <div
                    key={`${warning}-${index}`}
                    className="flex items-start gap-2 rounded-md bg-warning-soft p-2 text-xs text-warning-soft-foreground"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-20 bg-background">
                <TableRow>
                  <TableHead className="w-9">{DETAILS_HEADING}</TableHead>
                  <TableHead className="min-w-[190px]">{t("stock-transfer.item")}</TableHead>
                  <TableHead className="min-w-[150px]">{t("stock-transfer.source")}</TableHead>
                  <TableHead className="text-end">{t("stock-transfer.available")}</TableHead>
                  <TableHead className="text-end">{t("stock-transfer.last2Sent")}</TableHead>
                  <TableHead className="text-end">{t("stock-transfer.soldSince")}</TableHead>
                  <TableHead className="text-end">{t("stock-transfer.destOtw")}</TableHead>
                  <TableHead className="w-28 text-end">{t("stock-transfer.suggested")}</TableHead>
                  <TableHead className="w-10">{ACTIONS_HEADING}</TableHead>
                </TableRow>
              </TableHeader>
              <SmartTransferGeneratorDialogSectionTableBody
                expandedLineIds={expandedLineIds}
                getInventory={getInventory}
                lines={lines}
                setExpandedLineIds={setExpandedLineIds}
                setLines={setLines}
                sourceLocationIds={sourceLocationIds}
                sourceNameById={sourceNameById}
                updateLineQuantity={updateLineQuantity}
                updateLineSource={updateLineSource}
              />
            </Table>
          </div>

          <div className="border-t p-4" data-testid="smart-transfer-manual">
            <div className="mb-2 flex items-center gap-2">
              <Plus className="h-4 w-4" />
              <p className="text-sm font-medium">{t("stock-transfer.addAnotherItem")}</p>
            </div>
            <div className="grid gap-2 md:grid-cols-[minmax(180px,1fr)_minmax(150px,220px)_100px_auto]">
              <Select value={manualItemId?.toString() ?? ""} onValueChange={(value) => setManualItemId(Number(value))}>
                <SelectTrigger aria-label={t("stock-transfer.stockItem")}>
                  <SelectValue placeholder={t("stock-transfer.stockItem")} />
                </SelectTrigger>
                <SelectContent>
                  {stockItems.map((item) => (
                    <SelectItem key={item.id} value={item.id.toString()}>
                      {item.name} ({item.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={manualSourceId?.toString() ?? ""}
                onValueChange={(value) => setManualSourceId(Number(value))}
              >
                <SelectTrigger aria-label={t("stock-transfer.source")}>
                  <SelectValue placeholder={t("stock-transfer.source")} />
                </SelectTrigger>
                <SelectContent>
                  {sourceLocationIds.map((sourceId) => (
                    <SelectItem key={sourceId} value={sourceId.toString()}>
                      {sourceNameById.get(sourceId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <NumericInput
                {...QUANTITY_FIELD}
                value={manualQuantity}
                onChange={(event) => setManualQuantity(event.target.value)}
              />
              <Button type="button" variant="outline" onClick={addManualLine}>
                <Plus className="me-1 h-4 w-4" /> {t("stock-transfer.add")}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
