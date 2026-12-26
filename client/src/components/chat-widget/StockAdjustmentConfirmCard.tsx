// Extracted from ./ConfirmCards.tsx to keep that module under the source-size cap.
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Check, Loader2, Package, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockAdjustmentDraft } from "./chatWidgetTypes";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export { VoucherSearchResultsCard } from "./VoucherSearchResultsCard";

// ── Stock Adjustment Confirmation Card ───────────────────────────────
export function StockAdjustmentConfirmCard({
  draft,
  onConfirm,
  onDismiss,
  isSubmitting,
}: {
  draft: StockAdjustmentDraft;
  onConfirm: (resolved: StockAdjustmentDraft) => void;
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const [selectedItems, setSelectedItems] = useState<{ id: number; name: string }[]>(() =>
    draft.items.map((i) => ({ id: i.stockItemId, name: i.stockItemName }))
  );
  const [selectedLocationId, setSelectedLocationId] = useState(draft.locationId);
  const [selectedLocationName, setSelectedLocationName] = useState(draft.locationName);

  const produces = draft.items.filter((i) => i.type === "PRODUCE");
  const consumes = draft.items.filter((i) => i.type === "CONSUME");
  const adjType =
    produces.length > 0 && consumes.length > 0
      ? t("chat.mixed")
      : produces.length > 0
        ? t("chat.production")
        : t("chat.consumption");

  const locCandidates = draft.locationCandidates ?? [];
  const hasLocChoice = locCandidates.length > 1;

  const handleConfirm = () => {
    const resolved: StockAdjustmentDraft = {
      ...draft,
      locationId: selectedLocationId,
      locationName: selectedLocationName,
      items: draft.items.map((item, i) => ({
        ...item,
        stockItemId: selectedItems[i].id,
        stockItemName: selectedItems[i].name,
      })),
    };
    onConfirm(resolved);
  };

  return (
    <div
      className="mt-2 rounded-md border border-warning-soft-border bg-warning-soft overflow-hidden"
      data-testid="stock-adj-confirm-card"
    >
      <div className="px-3 py-2 bg-warning-soft flex items-center gap-2">
        <Package className="h-4 w-4 text-warning-soft-foreground shrink-0" />
        <span className="text-sm font-semibold text-warning-soft-foreground">
          {tNode("chat.createVoucherLabel", { adjType })}
        </span>
      </div>
      <div className="px-3 py-2 space-y-2 text-xs">
        <div className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.date")}</span>
          <span className="font-medium text-foreground">{draft.date}</span>
        </div>

        {/* Location — dropdown if multiple candidates */}
        <div className="flex justify-between gap-2 text-muted-foreground items-center">
          <span className="shrink-0">{t("chat.location")}</span>
          {hasLocChoice ? (
            <Select
              value={String(selectedLocationId)}
              onValueChange={(value) => {
                const id = Number(value);
                const loc = locCandidates.find((l) => l.id === id);
                if (loc) {
                  setSelectedLocationId(id);
                  setSelectedLocationName(loc.name);
                }
              }}
            >
              <SelectTrigger
                className="h-7 max-w-[180px] px-1.5 text-xs font-medium text-foreground"
                aria-label={t("chat.location")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {locCandidates.map((l) => (
                  <SelectItem key={l.id} value={String(l.id)}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="font-medium text-foreground">{selectedLocationName}</span>
          )}
        </div>

        {draft.notes && (
          <div className="flex justify-between gap-2 text-muted-foreground">
            <span>{t("chat.notes")}</span>
            <span className="font-medium text-foreground truncate max-w-[180px]">{draft.notes}</span>
          </div>
        )}
        {draft.optional && (
          <div className="flex justify-between gap-2 text-muted-foreground">
            <span>{t("chat.status")}</span>
            <span className="font-medium text-warning-soft-foreground">{t("chat.optional")}</span>
          </div>
        )}

        {/* Items table */}
        <div className="border-t pt-1.5 mt-0.5 space-y-1.5">
          {(() => {
            const hasStockPreview = draft.items.some((i) => i.currentStock !== undefined);
            const cols = hasStockPreview ? "grid-cols-[1fr_42px_32px_48px_70px]" : "grid-cols-[1fr_50px_36px_48px]";
            return (
              <>
                <div
                  className={`grid ${cols} gap-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wide`}
                >
                  <span>{t("chat.item")}</span>
                  <span className="text-center">{t("chat.type")}</span>
                  <span className="text-end">{t("chat.qty")}</span>
                  <span className="text-end">{t("chat.rate")}</span>
                  {hasStockPreview && <span className="text-end">{t("chat.stock")}</span>}
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1.5 pe-1">
                  {draft.items.map((item, i) => {
                    const candidates = item.candidates ?? [];
                    const hasChoice = candidates.length > 1;
                    const isNegative = item.projectedStock !== undefined && item.projectedStock < 0;
                    return (
                      <div key={i} className={`grid ${cols} gap-1 items-center`}>
                        {hasChoice ? (
                          <Select
                            value={String(selectedItems[i].id)}
                            onValueChange={(value) => {
                              const id = Number(value);
                              const c = candidates.find((c) => c.id === id);
                              if (c) {
                                setSelectedItems((prev) =>
                                  prev.map((s, idx) => (idx === i ? { id: c.id, name: c.name } : s))
                                );
                              }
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
                          <span className="truncate text-foreground">{selectedItems[i].name}</span>
                        )}
                        <span
                          className={`text-center text-[11px] font-semibold ${item.type === "PRODUCE" ? "text-success-soft-foreground" : "text-destructive"}`}
                        >
                          {item.type === "PRODUCE" ? t("chat.produce") : t("chat.consume")}
                        </span>
                        <span className="text-end text-foreground">{item.quantity.toLocaleString()}</span>
                        <span className="text-end text-muted-foreground">
                          {item.rate > 0 ? (
                            formatNumber(item.rate, { maximumFractionDigits: 2 })
                          ) : (
                            <span className="italic text-[11px]">—</span>
                          )}
                        </span>
                        {hasStockPreview && (
                          <span
                            className={`text-end text-[11px] ${isNegative ? "text-destructive font-semibold" : "text-muted-foreground"}`}
                          >
                            {item.currentStock !== undefined ? `${item.currentStock}→` : ""}
                            {item.projectedStock !== undefined ? (
                              <span className={isNegative ? "text-destructive" : "text-success-soft-foreground"}>
                                {item.projectedStock}
                              </span>
                            ) : null}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
        {draft.items.some((i) => i.projectedStock !== undefined && i.projectedStock < 0) && (
          <p className="text-[11px] text-destructive border-t pt-1">{t("chat.warningStockWouldGo")}</p>
        )}
      </div>
      <ConfirmActions onDismiss={onDismiss} isSubmitting={isSubmitting} handleConfirm={handleConfirm} />
    </div>
  );
}

function ConfirmActions({
  onDismiss,
  isSubmitting,
  handleConfirm,
}: {
  onDismiss: () => void;
  isSubmitting: boolean;
  handleConfirm: () => void;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 py-2 border-t flex gap-2 justify-end">
      <DismissButton onDismiss={onDismiss} isSubmitting={isSubmitting} />
      <Button size="sm" onClick={handleConfirm} disabled={isSubmitting} data-testid="button-confirm-stock-adj">
        {isSubmitting ? <Loader2 className="h-3.5 w-3.5 me-1 animate-spin" /> : <Check className="h-3.5 w-3.5 me-1" />}
        {t("chat.confirmCreate")}
      </Button>
    </div>
  );
}

function DismissButton({ onDismiss, isSubmitting }: { onDismiss: () => void; isSubmitting: boolean }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onDismiss}
      disabled={isSubmitting}
      data-testid="button-dismiss-stock-adj"
    >
      <XCircle className="h-3.5 w-3.5 me-1" /> {t("chat.dismiss")}
    </Button>
  );
}
