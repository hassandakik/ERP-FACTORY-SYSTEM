import { searchAny } from "@shared/searchNormalization";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockTransferMobileSourceInput } from "./StockTransferMobileSourceInput";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { typedTransferQuantity } from "./typedTransferQuantity";
import { StockTransferMobileItemInput } from "./StockTransferMobileItemInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

function MobileRemoveRowButton({ onRemove, index }: { onRemove: () => void; index: number }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onRemove}
      className="h-7 w-7"
      aria-label={t("vouchers.remove2")}
      data-testid={`button-remove-transfer-mobile-${index}`}
    >
      <X className="h-3.5 w-3.5" />
    </Button>
  );
}

export function StockTransferMobileEntries({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS, locations, formatAmount } = model;
  const { transferFields, transferEntries, removeTransfer, stockTransferForm, posSelectedSourceId } = model.lines;
  const {
    activeTransferRow,
    activeFieldType,
    transferInventory,
    transferSearchTerm,
    transferSourceSearchTerm,
    transferFocusIdRef,
    setActiveTransferRow,
    setActiveFieldType,
    setShowSourceSidebar,
    setShowItemSidebar,
    setTransferInventorySource,
    setTransferSearchTerm,
    setTransferHighlightedIndex,
    transferInventorySource,
  } = model.lookup;

  return (
    <div className="sm:hidden p-3 space-y-2">
      {transferFields.map((field, index) => {
        const entry = transferEntries[index];
        const mobileFilteredItems =
          activeTransferRow === index && activeFieldType === "item"
            ? transferInventory
                .filter((item) => {
                  if (!transferSearchTerm.trim()) return true;
                  return searchAny(transferSearchTerm, item.stockItemName, item.stockItemCode);
                })
                .sort((a, b) => (a.stockItemName || "").localeCompare(b.stockItemName || ""))
                .slice(0, 10)
            : [];
        const mobileFilteredLocs =
          activeTransferRow === index && activeFieldType === "source"
            ? locations
                .filter((loc) => {
                  if (!transferSourceSearchTerm.trim()) return true;
                  return searchAny(transferSourceSearchTerm, loc.name, loc.code);
                })
                .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                .slice(0, 8)
            : [];
        return (
          <div
            key={field.id}
            className={
              isPOS
                ? "pos-transfer-mobile-row border rounded-md p-3 space-y-2 bg-card"
                : "border rounded-md p-3 space-y-2 bg-card"
            }
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground font-medium">#{index + 1}</span>
              {transferFields.length > 1 && (
                <MobileRemoveRowButton onRemove={() => removeTransfer(index)} index={index} />
              )}
            </div>
            <StockTransferMobileSourceInput
              model={model}
              entry={entry}
              index={index}
              mobileFilteredLocs={mobileFilteredLocs}
            />
            <StockTransferMobileItemInput
              activeTransferRow={activeTransferRow}
              index={index}
              activeFieldType={activeFieldType}
              transferSearchTerm={transferSearchTerm}
              entry={entry}
              setTransferSearchTerm={setTransferSearchTerm}
              setTransferHighlightedIndex={setTransferHighlightedIndex}
              stockTransferForm={stockTransferForm}
              transferFocusIdRef={transferFocusIdRef}
              setActiveTransferRow={setActiveTransferRow}
              setActiveFieldType={setActiveFieldType}
              setShowItemSidebar={setShowItemSidebar}
              setShowSourceSidebar={setShowSourceSidebar}
              setTransferInventorySource={setTransferInventorySource}
              isPOS={isPOS}
              posSelectedSourceId={posSelectedSourceId}
              mobileFilteredItems={mobileFilteredItems}
              transferInventorySource={transferInventorySource}
              locations={locations}
            />
            <MobileQuantityFields model={model} entry={entry} index={index} />
            {!isPOS && (
              <div className="flex items-center justify-between px-1">
                <span className="text-xs text-muted-foreground">{t("vouchers.amount")}</span>
                <span className="text-sm font-mono font-medium">
                  {formatAmount(parseFloat(entry?.quantity || "0") * parseFloat(entry?.rate || "0"))}
                </span>
              </div>
            )}
          </div>
        );
      })}
      <MobileTransferFooter model={model} />
    </div>
  );
}

function MobileQuantityFields({
  model,
  entry,
  index,
}: {
  model: StockTransferFormModel;
  entry: StockTransferFormModel["lines"]["transferEntries"][number];
  index: number;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS, stockTransferToEdit, voucherIdToEdit } = model;
  const { stockTransferForm } = model.lines;
  const { setTransferQtyDraft, transferQtyDraft } = model.lookup;
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">{t("vouchers.qty")}</label>
        <input
          type="text"
          inputMode="decimal"
          value={transferQtyDraft[`m${index}`] !== undefined ? transferQtyDraft[`m${index}`] : entry?.quantity || ""}
          onFocus={() => setTransferQtyDraft((prev) => ({ ...prev, [`m${index}`]: entry?.quantity || "" }))}
          onChange={(e) => {
            const raw = e.target.value;
            setTransferQtyDraft((prev) => ({ ...prev, [`m${index}`]: raw }));
            if (!raw.startsWith("+") && !raw.startsWith("-")) {
              stockTransferForm.setValue(`entries.${index}.quantity`, raw);
            }
          }}
          onBlur={() => {
            const raw = (transferQtyDraft[`m${index}`] ?? "").trim();
            setTransferQtyDraft((prev) => {
              const n = { ...prev };
              delete n[`m${index}`];
              return n;
            });
            const quantity = typedTransferQuantity(
              raw,
              entry,
              voucherIdToEdit ? stockTransferToEdit?.items : undefined
            );
            if (quantity !== null) stockTransferForm.setValue(`entries.${index}.quantity`, quantity);
          }}
          placeholder={voucherIdToEdit ? t("vouchers.t1ToReduce2") : "0"}
          data-testid={`input-transfer-quantity-mobile-${index}`}
          className="w-full px-3 py-2 text-sm border rounded-md bg-background outline-hidden focus:ring-1 focus:ring-ring font-mono text-end"
        />
      </div>
      {!isPOS && (
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">{t("vouchers.rate")}</label>
          <input
            type="number"
            step="0.01"
            value={entry?.rate || ""}
            onChange={(e) => stockTransferForm.setValue(`entries.${index}.rate`, e.target.value)}
            placeholder="0.00"
            data-testid={`input-transfer-rate-mobile-${index}`}
            className="w-full px-3 py-2 text-sm border rounded-md bg-background outline-hidden focus:ring-1 focus:ring-ring font-mono text-end"
          />
        </div>
      )}
    </div>
  );
}

function MobileTransferFooter({ model }: { model: StockTransferFormModel }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { formatAmount, isPOS } = model;
  const { appendTransfer, transferTotal } = model.lines;
  return (
    <div className="flex items-center justify-between pt-1 px-0.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          appendTransfer({
            sourceLocationId: 0,
            sourceLocationName: "",
            stockItemId: 0,
            stockItemCode: "",
            stockItemName: "",
            quantity: "",
            rate: "",
          })
        }
        data-testid="button-add-transfer-row-mobile"
      >
        <Plus className="h-4 w-4 me-2" />
        {t("vouchers.addRow")}
      </Button>
      {!isPOS && (
        <div className="font-bold font-mono text-sm">
          {tNode("vouchers.total3", { transferTotal: formatAmount(transferTotal) })}
        </div>
      )}
    </div>
  );
}
