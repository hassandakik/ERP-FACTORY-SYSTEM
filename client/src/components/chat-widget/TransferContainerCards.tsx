import { renderDraftWarning, renderRemoveItemButton, analysisRowClass } from "./transferAnalysisActions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { ArrowLeftRight, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockTransferDraft } from "./chatWidgetTypes";
import { cn } from "@/lib/utils";
import { formatOtwLine } from "./TransferContainerCardsParts";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";
export { VerifyContainerCard, DataQueryResultCard } from "./TransferContainerCardsParts";

// ── Stock Transfer Confirmation Card ───────────────────────────────
export function StockTransferConfirmCard({
  draft,
  onConfirm,
  onDismiss,
  isSubmitting,
}: {
  draft: StockTransferDraft;
  onConfirm: (resolved: StockTransferDraft) => void;
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  const [editDate, setEditDate] = useState(draft.date);
  const [editNotes, setEditNotes] = useState(draft.notes || "");
  const [editItems, setEditItems] = useState(() =>
    draft.items.map((i) => ({
      ...i,
      selectedId: i.stockItemId,
      selectedName: i.stockItemName,
      qtyStr: String(i.quantity),
    }))
  );

  const hasInsufficientStock = editItems.some((i) => {
    const qty = parseFloat(i.qtyStr) || 0;
    return i.currentStock !== undefined && qty > i.currentStock;
  });

  const isAnalysis = draft.optional === true;
  const hasNoSuggestions = isAnalysis && editItems.length === 0 && !draft.locationCandidates?.length;

  // A draft can legitimately be an ambiguous-candidate placeholder (source/
  // destination id 0, no items yet) while the user picks one of several
  // matching locations — that state must never reach the confirm API. Guard
  // here so a stale/incomplete draft can't slip a "Source and destination
  // locations are required" 400 through to the user.
  const hasAmbiguousLocation = !!draft.locationCandidates?.length;
  const hasValidLocations =
    !hasAmbiguousLocation &&
    Number(draft.sourceLocationId) > 0 &&
    Number(draft.destinationLocationId) > 0 &&
    draft.sourceLocationId !== draft.destinationLocationId;
  const hasSubmittableItems = editItems.some((i) => (parseFloat(i.qtyStr) || 0) > 0);
  const isDraftIncomplete = hasAmbiguousLocation || !hasValidLocations || !hasSubmittableItems;

  const removeItem = (idx: number) => setEditItems((prev) => prev.filter((_, i) => i !== idx));
  const handleConfirmClick = () => {
    const resolved: StockTransferDraft = {
      ...draft,
      date: editDate,
      notes: editNotes,
      items: editItems
        .filter((i) => (parseFloat(i.qtyStr) || 0) > 0)
        .map((i) => ({
          ...i,
          stockItemId: i.selectedId,
          stockItemName: i.selectedName,
          quantity: parseFloat(i.qtyStr) || i.quantity,
        })),
    };
    onConfirm(resolved);
  };
  const renderArrowLeftRight = () => (
    <Button
      size="sm"
      onClick={handleConfirmClick}
      disabled={isSubmitting || hasNoSuggestions || isDraftIncomplete}
      data-testid="button-confirm-stock-transfer"
    >
      {isSubmitting ? (
        <Loader2 className="h-3.5 w-3.5 me-1 animate-spin" />
      ) : (
        <ArrowLeftRight className="h-3.5 w-3.5 me-1" />
      )}
      {isAnalysis ? t("chat.createOptionalTransfer") : t("chat.confirmTransfer")}
    </Button>
  );
  return (
    <div
      className="mt-2 rounded-md border border-blue-500/30 bg-blue-500/5 overflow-hidden"
      data-testid="stock-transfer-confirm-card"
    >
      <AnalysisBanner isAnalysis={isAnalysis} />
      {isAnalysis && draft.analysisSummary && (
        <div className="px-3 py-2 bg-blue-500/5 border-b border-blue-500/10">
          <p className="text-[11px] text-muted-foreground leading-snug">{draft.analysisSummary}</p>
        </div>
      )}
      <div className="px-3 py-2 space-y-1.5 text-xs">
        <label className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.date")}</span>
          <input
            type="date"
            value={editDate}
            onChange={(e) => setEditDate(e.target.value)}
            className="text-xs font-medium text-foreground bg-background border rounded-sm px-1.5 py-0.5"
            data-testid="input-transfer-date"
          />
        </label>
        <div className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.from")}</span>
          <span className="font-medium text-foreground truncate max-w-[170px]">{draft.sourceLocationName}</span>
        </div>
        <div className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.to")}</span>
          <span className="font-medium text-foreground truncate max-w-[170px]">{draft.destinationLocationName}</span>
        </div>
        {draft.analysisDateRange && (
          <div className="flex justify-between gap-2 text-muted-foreground items-center">
            <span className="shrink-0">{t("chat.analyzed")}</span>
            <span className="font-medium text-foreground truncate max-w-[170px]">
              {draft.analysisDateRange.from} → {draft.analysisDateRange.to}
            </span>
          </div>
        )}
        <label className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.notes")}</span>
          <input
            type="text"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            placeholder={t("chat.optionalNotes")}
            className="text-xs font-medium text-foreground bg-background border rounded-sm px-1.5 py-0.5 max-w-[170px] w-full"
            data-testid="input-transfer-notes"
          />
        </label>
        {hasNoSuggestions ? (
          <p className="text-[11px] text-muted-foreground border-t pt-1.5">{t("chat.noItemsCurrentlyQualify")}</p>
        ) : (
          <div className="border-t pt-1.5 mt-1.5 space-y-2 max-h-72 overflow-y-auto pe-1">
            {editItems.map((item, i) => {
              const qty = parseFloat(item.qtyStr) || 0;
              const insufficient = item.currentStock !== undefined && qty > item.currentStock;
              const candidates = item.candidates ?? [];
              const hasChoice = candidates.length > 1;
              const renderSelectTrigger = () => (
                <div className="grid grid-cols-[1fr_50px_60px_auto] gap-1 items-center">
                  {hasChoice ? (
                    <Select
                      value={String(item.selectedId)}
                      onValueChange={(value) => {
                        const id = Number(value);
                        const c = candidates.find((c) => c.id === id);
                        if (c)
                          setEditItems((prev) =>
                            prev.map((it, idx) => (idx === i ? { ...it, selectedId: c.id, selectedName: c.name } : it))
                          );
                      }}
                    >
                      <SelectTrigger
                        className="h-7 w-full px-1.5 text-xs font-medium text-foreground"
                        aria-label={t("chat.item")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {candidates.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                            {c.code ? ` (${c.code})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="truncate text-foreground font-medium">
                      {item.selectedName}
                      {item.stockItemCode ? ` (${item.stockItemCode})` : ""}
                    </span>
                  )}
                  <input
                    type="number"
                    aria-label={t("chat.qty")}
                    min="0"
                    value={item.qtyStr}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((it, idx) => (idx === i ? { ...it, qtyStr: e.target.value } : it))
                      )
                    }
                    className={`text-end text-foreground bg-background border rounded-sm px-1 py-0.5 text-[11px] w-full ${insufficient ? "border-destructive" : ""}`}
                    data-testid={`input-transfer-qty-${i}`}
                  />
                  <span
                    className={`text-end text-[11px] ${insufficient ? "text-destructive font-semibold" : "text-muted-foreground"}`}
                  >
                    {item.currentStock !== undefined
                      ? formatNumber(item.currentStock, { maximumFractionDigits: 2 })
                      : "—"}
                  </span>
                  {renderRemoveItemButton(isAnalysis, removeItem, i)}
                </div>
              );
              return (
                <div key={i} className={cn("rounded-sm border border-border/50 p-1.5", analysisRowClass(isAnalysis))}>
                  {renderSelectTrigger()}
                  {isAnalysis && <TransferLineQuantities item={item} />}
                </div>
              );
            })}
          </div>
        )}
        {hasInsufficientStock && (
          <p className="text-[11px] text-destructive border-t pt-1">{t("chat.warningTransferQuantityExceeds")}</p>
        )}
        {renderDraftWarning(hasNoSuggestions, isDraftIncomplete, hasAmbiguousLocation, hasValidLocations)}
        {isAnalysis && (
          <p className="text-[11px] text-warning-soft-foreground border-t pt-1">{t("chat.thisIsOptionalInventory")}</p>
        )}
      </div>
      <div className="px-3 py-2 border-t flex gap-2 justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={onDismiss}
          disabled={isSubmitting}
          data-testid="button-dismiss-stock-transfer"
        >
          <XCircle className="h-3.5 w-3.5 me-1" /> {t("chat.dismiss")}
        </Button>
        {renderArrowLeftRight()}
      </div>
    </div>
  );
}

function TransferLineQuantities({ item }: { item: StockTransferDraft["items"][number] }) {
  const { tNode } = useModuleTranslation(chatCatalog);
  return (
    <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
      <span>
        {tNode("chat.sourceQty", {
          sourceQty: <span className="text-foreground">{item.sourceQty ?? "—"}</span>,
        })}
      </span>
      <span>
        {tNode("chat.destQty", {
          destinationQty: <span className="text-foreground">{item.destinationQty ?? "—"}</span>,
        })}
      </span>
      <span>
        {tNode("chat.sourceSalesDay", {
          sourceSalesQty: <span className="text-foreground">{item.sourceSalesQty ?? 0}</span>,
          sourceSalesRate: item.sourceSalesRate ?? 0,
        })}
      </span>
      <span>
        {tNode("chat.destSalesDay", {
          destinationSalesQty: <span className="text-foreground">{item.destinationSalesQty ?? 0}</span>,
          destinationSalesRate: item.destinationSalesRate ?? 0,
        })}
      </span>
      <span className="col-span-2">{formatOtwLine(item.otwQty, item.otwDetails, item.otwSummary)}</span>
      <span>
        {tNode("chat.confidence", {
          value: (
            <span className="text-foreground">
              {item.confidence !== undefined ? `${Math.round(item.confidence * 100)}%` : "—"}
            </span>
          ),
        })}
      </span>
      {(item.previousTransferCount ?? 0) > 0 && (
        <span className="col-span-2">
          {tNode("chat.previousTransfersUnitsLast", {
            previousTransferCount: item.previousTransferCount,
            previousTransferQty: item.previousTransferQty,
            lastTransferDate: item.lastTransferDate,
          })}
        </span>
      )}
      {item.reason && <span className="col-span-2 italic">{item.reason}</span>}
    </div>
  );
}

function AnalysisBanner({ isAnalysis }: { isAnalysis: boolean }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 py-2 bg-blue-500/10 flex items-center gap-2">
      <ArrowLeftRight className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
      <span className="text-sm font-semibold text-blue-700 dark:text-blue-400">
        {isAnalysis ? t("chat.aiSuggestedStockTransfer") : t("chat.stockTransfer")}
      </span>
    </div>
  );
}
