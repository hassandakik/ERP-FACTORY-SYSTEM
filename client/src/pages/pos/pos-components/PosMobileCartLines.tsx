// Extracted from ./PosMobileLayout.tsx
import { ShoppingCart, Trash2, Minus, Plus } from "lucide-react";
import { usePosNumericDraft } from "../hooks/usePosNumericDraft";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { SaleRow } from "./posTypes";
import type { usePosMobileLayoutModel } from "./PosMobileLayoutModel";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PosMobileCartLines({
  m,
  rows,
  setRows,
  updateRow,
  formatDisplayAmount,
}: {
  m: ReturnType<typeof usePosMobileLayoutModel>;
  rows: SaleRow[];
  setRows: Dispatch<SetStateAction<SaleRow[]>>;
  updateRow: (index: number, field: keyof SaleRow, value: string | number) => void;
  formatDisplayAmount: (v: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  const numericDraft = usePosNumericDraft();

  return (
    <section className="min-w-0 space-y-3 px-3 py-4 sm:px-4" aria-labelledby="pos-mobile-cart-title">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="pos-mobile-cart-title" className="text-base font-semibold">
            {t("pos.posMobileCartLines.currentSale")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {m.validRows.length} {m.validRows.length === 1 ? "item" : "items"}{" "}
            {tNode("pos.posMobileCartLines.qty", { quantity: m.quantity.toFixed(0) })}
          </p>
        </div>
        <ShoppingCart className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>

      {m.cartRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-14 text-center text-muted-foreground">
          <ShoppingCart className="h-12 w-12 opacity-30" />
          <p className="text-sm">{t("pos.posMobileCartLines.searchAboveToAddItems")}</p>
        </div>
      ) : (
        m.cartRows.map((row) => {
          const actualIndex = rows.indexOf(row);
          return (
            <Card key={row.id} className="min-w-0 p-3 shadow-xs sm:p-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="wrap-break-word text-sm font-semibold leading-snug sm:text-base">{row.itemName}</p>
                  <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">{row.stockItemCode}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setRows((current) => current.filter((_, index) => index !== actualIndex))}
                  className="h-11 w-11 shrink-0 text-destructive hover:text-destructive"
                  aria-label={t("pos.posMobileCartLines.remove", { itemName: String(row.itemName) })}
                  data-testid={`button-mobile-delete-${actualIndex}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor={`input-mobile-qty-${actualIndex}`} className="text-xs text-muted-foreground">
                    {t("pos.posMobileCartLines.quantity")}
                  </Label>
                  <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11"
                      onClick={() =>
                        updateRow(actualIndex, "quantity", String(Math.max(0, Number(row.quantity || 0) - 1)))
                      }
                      aria-label={t("pos.posMobileCartLines.decreaseQuantityFor", { itemName: String(row.itemName) })}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <input
                      id={`input-mobile-qty-${actualIndex}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={numericDraft.valueFor(`${row.id}:quantity`, row.quantity)}
                      onChange={(event) => {
                        numericDraft.remember(`${row.id}:quantity`, event.target.value);
                        updateRow(actualIndex, "quantity", event.target.value);
                      }}
                      onBlur={() => numericDraft.clear(`${row.id}:quantity`)}
                      className="h-11 min-w-0 rounded-lg border border-input bg-background text-center text-base font-semibold tabular-nums outline-hidden focus:ring-2 focus:ring-ring"
                      data-testid={`input-mobile-qty-${actualIndex}`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11"
                      onClick={() => updateRow(actualIndex, "quantity", String(Number(row.quantity || 0) + 1))}
                      aria-label={t("pos.posMobileCartLines.increaseQuantityFor", { itemName: String(row.itemName) })}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={`input-mobile-rate-${actualIndex}`} className="text-xs text-muted-foreground">
                      {t("pos.posMobileCartLines.rate")}
                    </Label>
                    <input
                      id={`input-mobile-rate-${actualIndex}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={numericDraft.valueFor(`${row.id}:rate`, row.rate)}
                      onChange={(event) => {
                        numericDraft.remember(`${row.id}:rate`, event.target.value);
                        updateRow(actualIndex, "rate", event.target.value);
                      }}
                      onBlur={() => numericDraft.clear(`${row.id}:rate`)}
                      className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-end text-base font-mono tabular-nums outline-hidden focus:ring-2 focus:ring-ring"
                      data-testid={`input-mobile-rate-${actualIndex}`}
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <span className="block text-xs text-muted-foreground">{t("pos.posMobileCartLines.total")}</span>
                    <div className="flex h-11 min-w-0 items-center justify-end rounded-lg bg-muted/50 px-2 font-mono text-base font-bold tabular-nums">
                      <span className="truncate">{formatDisplayAmount(row.amount)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          );
        })
      )}
    </section>
  );
}
