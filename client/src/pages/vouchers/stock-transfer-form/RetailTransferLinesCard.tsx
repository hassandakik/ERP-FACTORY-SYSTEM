// Extracted from ./RetailVoucherTransferForm.tsx
import { Barcode, Search, Trash2 } from "lucide-react";
import { VoucherActionBar } from "../VoucherActionBar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import { type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { type TransferLine, type Location } from "./RetailTransferLocationSelects";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export const availableQty = (item: RetailPosItem): number => Math.max(0, Number(item.quantity) || 0);
export function RetailTransferLinesCard({
  lines,
  changeQuantity,
  saving,
  setLines,
  addedQty,
  notes,
  setNotes,
  sourceId,
  destinationId,
  save,
  retailSummary,
  locations,
  handleScan,
  search,
  scanInput,
  setSearch,
  locationsLoading,
  itemsLoading,
  items,
  itemsError,
  addItem,
  scanning,
}: {
  lines: TransferLine[];
  changeQuantity: (variantId: number, value: number) => void;
  saving: boolean;
  setLines: React.Dispatch<React.SetStateAction<TransferLine[]>>;
  addedQty: number;
  notes: string;
  setNotes: React.Dispatch<React.SetStateAction<string>>;
  sourceId: number | null;
  destinationId: number | null;
  save: () => Promise<void>;
  retailSummary: string;
  locations: Location[];
  handleScan: (raw: string) => Promise<void>;
  search: string;
  scanInput: React.RefObject<HTMLInputElement | null>;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  locationsLoading: boolean;
  itemsLoading: boolean;
  items: RetailPosItem[];
  itemsError: boolean;
  addItem: (item: RetailPosItem) => void;
  scanning: boolean;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const renderRetailPhotoGallery = () =>
    !sourceId ? (
      <div className="p-5 text-sm text-muted-foreground">
        {locationsLoading ? t("vouchers.loadingLocations") : t("vouchers.chooseASourceLocation")}
      </div>
    ) : itemsLoading && !items.length ? (
      <div className="p-5 text-sm text-muted-foreground">{t("vouchers.loadingItems")}</div>
    ) : itemsError ? (
      <div className="p-5 text-sm text-destructive">{t("vouchers.unableToLoadInventory")}</div>
    ) : !items.length ? (
      <div className="p-5 text-sm text-muted-foreground">{t("vouchers.noMatchingItemsFound")}</div>
    ) : (
      items.map((item) => (
        <div key={item.variantId} className="flex items-center gap-2 border-b p-2 hover:bg-muted/30">
          <RetailPhotoGallery
            images={item.imageUrls ?? []}
            title={`${item.brand} · ${item.name} · ${item.color} / ${item.size}`}
            imageClassName="h-14 w-14 rounded border"
          />
          <button
            type="button"
            onClick={() => addItem(item)}
            disabled={saving || scanning || availableQty(item) < 1}
            className="min-w-0 flex-1 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            data-testid={`retail-transfer-pick-${item.variantId}`}
            aria-label={t("vouchers.addToTransfer", {
              name: item.name,
              color: item.color,
              size: item.size,
            })}
          >
            <div className="truncate text-sm font-semibold">{item.name}</div>
            <div className="truncate text-xs text-muted-foreground">
              {item.brand} · {item.color} / {item.size}
            </div>
            <div className="truncate font-mono text-xs text-muted-foreground">{item.barcode}</div>
            <div className="text-xs font-medium">
              {availableQty(item) > 0
                ? t("vouchers.available2", { availableQty: availableQty(item) })
                : t("vouchers.outOfStock")}
            </div>
          </button>
        </div>
      ))
    );
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="min-w-0 overflow-hidden">
        <div className="grid grid-cols-[2rem_minmax(0,1fr)_5.5rem_3rem] gap-2 border-b bg-muted/50 px-3 py-3 text-xs font-semibold sm:grid-cols-[3rem_minmax(0,1fr)_8rem_3rem]">
          <span>#</span>
          <span>{t("vouchers.item")}</span>
          <span className="text-end">{t("vouchers.qty")}</span>
          <span />
        </div>
        <div className="max-h-[56vh] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          {lines.map((line, index) => (
            <div
              key={line.item.variantId}
              className="grid grid-cols-[2rem_minmax(0,1fr)_5.5rem_3rem] items-center gap-2 border-b px-3 py-2 sm:grid-cols-[3rem_minmax(0,1fr)_8rem_3rem]"
              data-testid={`retail-transfer-line-${line.item.variantId}`}
            >
              <span className="text-xs text-muted-foreground">{index + 1}</span>
              <div className="flex min-w-0 items-center gap-2">
                <RetailPhotoGallery
                  images={line.item.imageUrls ?? []}
                  title={`${line.item.brand} · ${line.item.name} · ${line.item.color} / ${line.item.size}`}
                  imageClassName="h-11 w-11 rounded border"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{line.item.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {line.item.brand} · {line.item.color} / {line.item.size}
                  </div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {tNode("vouchers.stock", { barcode: line.item.barcode, availableQty: availableQty(line.item) })}
                  </div>
                </div>
              </div>
              <NumericInput
                min={1}
                max={availableQty(line.item)}
                step={1}
                value={line.quantity || ""}
                onChange={(e) => changeQuantity(line.item.variantId, Number(e.target.value))}
                disabled={saving}
                aria-label={t("vouchers.transferQuantityFor", {
                  name: line.item.name,
                  color: line.item.color,
                  size: line.item.size,
                })}
                data-testid={`retail-transfer-qty-${line.item.variantId}`}
                className="h-9 text-end"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={saving}
                onClick={() =>
                  setLines((current) => current.filter((entry) => entry.item.variantId !== line.item.variantId))
                }
                aria-label={t("vouchers.remove3", { name: line.item.name })}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {!lines.length && (
            <div className="p-8 text-center text-sm text-muted-foreground">{t("vouchers.scanABarcodeOr")}</div>
          )}
        </div>
        <div className="flex justify-end gap-6 border-t bg-muted/30 px-4 py-3 text-sm">
          <span>{tNode("vouchers.items", { count: <strong>{lines.length}</strong> })}</span>
          <span>{tNode("vouchers.qty2", { addedQty: <strong>{addedQty}</strong> })}</span>
        </div>
        <div className="space-y-3 p-3">
          <textarea
            className="w-full min-h-16 resize-y rounded-md border bg-background px-3 py-2 text-sm"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t("vouchers.transferNotesOptional")}
            maxLength={2000}
            disabled={saving}
            data-testid="retail-transfer-notes"
          />
          <p className="text-xs text-muted-foreground">{t("vouchers.transfersMoveExactRetail")}</p>
        </div>
        {/* A retail transfer is always new (no edit), so the bar has Save and no Cancel. */}
        <VoucherActionBar
          isEditing={false}
          saving={saving}
          disabled={!sourceId || !destinationId || sourceId === destinationId || lines.length === 0}
          onSave={() => void save()}
          saveTestId="retail-transfer-save"
          data-testid="retail-transfer-actions"
          className="mt-0"
          summary={
            <span className="font-mono text-sm tabular-nums text-muted-foreground" dir="ltr">
              {retailSummary}
            </span>
          }
          phoneSummary={retailSummary}
        />
      </Card>
      <Card className="flex min-h-72 min-w-0 flex-col overflow-hidden xl:sticky xl:top-4 xl:max-h-[min(70vh,740px)]">
        <div className="space-y-2 border-b p-3">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span>{t("vouchers.searchItems2")}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {locations.find((loc) => loc.id === sourceId)?.name || t("vouchers.chooseSource")}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <form
              className="min-w-0 flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                void handleScan(search);
              }}
            >
              <div className="relative">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={scanInput}
                  autoComplete="off"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("vouchers.scanBarcodeOrSearch")}
                  className="ps-9 pe-9"
                  disabled={!sourceId || saving}
                  data-testid="retail-transfer-search-scan"
                  aria-label={t("vouchers.searchRetailVariantsOr")}
                />
                <Barcode className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              </div>
            </form>
            <MobileBarcodeScanner onScan={(code) => void handleScan(code)} disabled={!sourceId || saving} />
          </div>
          <div className="text-xs text-muted-foreground">{t("vouchers.clickAnItemTo")}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{renderRetailPhotoGallery()}</div>
        <div className="border-t p-2 text-xs text-muted-foreground">
          {scanning ? t("vouchers.checkingBarcode") : t("vouchers.scanWithAHardware")}
        </div>
      </Card>
    </div>
  );
}
