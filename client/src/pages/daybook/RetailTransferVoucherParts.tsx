import type { Dispatch, SetStateAction } from "react";
import { Trash2, Plus, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { RetailPosItem } from "@/pages/pos/retailPosTypes";
import type { RetailTransferDocument, TransferItem } from "./useRetailTransferVoucher";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookText, daybookCatalog } from "@/i18n/catalog/daybook";

type SetLines = Dispatch<SetStateAction<TransferItem[]>>;

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}

/** Route, status and total units of a transfer. */
export function TransferSummary({ data, items }: { data: RetailTransferDocument; items: TransferItem[] }) {
  const { t } = useModuleTranslation(daybookCatalog);
  const status =
    data.status === "otw" ? t("daybook.inTransit") : data.status === "received" ? t("daybook.received") : data.status;
  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
      <Fact label={t("daybook.from")} value={data.fromLocationName} />
      <Fact label={t("daybook.to")} value={data.toLocationName} />
      <Fact label={t("daybook.status")} value={status} />
      <Fact label={t("daybook.totalUnits")} value={items.reduce((sum, line) => sum + line.quantity, 0)} />
    </div>
  );
}

/** The transfer's lines; quantities are editable and lines removable while items can change. */
export function TransferLineList({
  items,
  canChangeItems,
  disabled,
  setLines,
}: {
  items: TransferItem[];
  canChangeItems: boolean;
  disabled: boolean;
  setLines: SetLines;
}) {
  const { tNode } = useModuleTranslation(daybookCatalog);
  const setQuantity = (variantId: number, quantity: number) =>
    setLines((current) => current.map((line) => (line.variantId === variantId ? { ...line, quantity } : line)));
  return (
    <div className="divide-y rounded-lg border">
      {items.map((item) => (
        <div key={item.variantId} className="flex items-center gap-3 p-3">
          {item.imageUrls[0] ? (
            <img src={item.imageUrls[0]} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
          ) : (
            <Package className="h-12 w-12 shrink-0 rounded bg-muted p-2 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <div className="break-words font-medium text-sm">{item.name}</div>
            <div className="text-xs text-muted-foreground">
              {[item.code, item.color, item.size, item.barcode].filter(Boolean).join(" · ")}
            </div>
          </div>
          {canChangeItems ? (
            <>
              <NumericInput
                aria-label={daybookText("daybook.quantityForNameBarcode", { name: item.name, barcode: item.barcode })}
                min="0.000001"
                step="any"
                className="w-20 sm:w-24"
                value={item.quantity || ""}
                disabled={disabled}
                onChange={(e) => setQuantity(item.variantId, Number(e.target.value))}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={daybookText("daybook.removeName", { name: item.name })}
                onClick={() => setLines((current) => current.filter((line) => line.variantId !== item.variantId))}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </>
          ) : (
            <span className="font-mono text-sm">{tNode("daybook.qtyLabel", { quantity: item.quantity })}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Search at the source location and add in-stock items not already on the transfer. */
export function TransferItemSearch({
  search,
  setSearch,
  searching,
  choices,
  lines,
  setLines,
  disabled,
}: {
  search: string;
  setSearch: (value: string) => void;
  searching: boolean;
  choices: RetailPosItem[];
  lines: TransferItem[];
  setLines: SetLines;
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const add = (item: RetailPosItem) => {
    setLines((current) =>
      current.some((line) => line.variantId === item.variantId) ? current : [...current, { ...item, quantity: 1 }]
    );
    setSearch("");
  };
  return (
    <>
      <Input
        aria-label={t("daybook.searchItemsSource")}
        placeholder={t("daybook.searchItemBarcode")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        disabled={disabled}
      />
      {searching && <p className="text-xs text-muted-foreground">{t("daybook.searching")}</p>}
      {search.trim() &&
        choices
          .filter((item) => !lines.some((line) => line.variantId === item.variantId) && item.quantity > 0)
          .map((item) => (
            <Button
              type="button"
              key={item.variantId}
              className="w-full justify-start whitespace-normal h-auto py-2 text-start"
              variant="outline"
              disabled={disabled}
              onClick={() => add(item)}
            >
              <Plus className="h-4 w-4 me-2 shrink-0" />
              {item.name} · {item.color} · {item.size} · {item.barcode}
            </Button>
          ))}
    </>
  );
}
