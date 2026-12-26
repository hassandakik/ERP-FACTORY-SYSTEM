// Extracted from ./PosMobileLayout.tsx
import { Search } from "lucide-react";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import type { InventoryItem } from "./posTypes";
import type { RefObject } from "react";
import type { usePosMobileLayoutModel } from "./PosMobileLayoutModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PosMobileProductPicker({
  mobileSearchInputRef,
  searchTerm,
  m,
  setSearchTerm,
  inventory,
}: {
  mobileSearchInputRef: RefObject<HTMLInputElement | null>;
  searchTerm: string;
  m: ReturnType<typeof usePosMobileLayoutModel>;
  setSearchTerm: (v: string) => void;
  inventory: InventoryItem[];
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <section
      className="sticky top-0 z-30 border-b bg-background/95 px-3 pb-3 pt-3 shadow-xs backdrop-blur-sm sm:px-4"
      aria-label={t("pos.posMobileProductPicker.productSearch")}
    >
      <label htmlFor="pos-mobile-product-search" className="mb-2 block text-sm font-semibold">
        {t("pos.posMobileProductPicker.addAnItem")}
      </label>
      <div className="relative">
        <div className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-input bg-background px-3 transition-all focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            id="pos-mobile-product-search"
            ref={mobileSearchInputRef as React.RefObject<HTMLInputElement>}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={Boolean(searchTerm && m.filteredInventory.length)}
            aria-controls={m.resultsId}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="search"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground"
            placeholder={t("pos.posMobileProductPicker.scanCodeOrTypeProductName")}
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            data-testid="input-mobile-product-search"
          />
          <MobileBarcodeScanner
            onScan={(code) => {
              const match = inventory.find((item) => item.code?.trim().toUpperCase() === code.trim().toUpperCase());
              if (match) m.openItemSheet(match);
              else setSearchTerm(code);
            }}
          />
          {searchTerm && <ClearProductSearchSection setSearchTerm={setSearchTerm} />}
        </div>

        {searchTerm && m.filteredInventory.length > 0 && (
          <div
            id={m.resultsId}
            role="listbox"
            aria-label={t("pos.posMobileProductPicker.matchingStockItems")}
            className="absolute inset-x-0 top-full z-40 mt-2 max-h-[min(22rem,48dvh)] overflow-y-auto overscroll-contain rounded-xl border bg-background shadow-xl"
          >
            {m.filteredInventory.map((item) => {
              const isOut = item.stock === 0;
              const isLow = !isOut && item.stock < 10;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected="false"
                  key={item.stockItemId ?? item.code}
                  className="flex min-h-14 w-full items-center justify-between gap-3 border-b px-3 py-3 text-start transition-colors last:border-b-0 hover:bg-muted/50 active:bg-primary/10 sm:px-4"
                  onClick={() => m.openItemSheet(item)}
                  data-testid={`button-mobile-select-item-${item.stockItemId ?? item.code}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-break-word text-sm font-semibold leading-snug sm:text-base">
                      {item.name}
                    </span>
                    <span className="mt-0.5 block break-all font-mono text-xs text-muted-foreground">{item.code}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-xs font-bold tabular-nums ${
                      isOut
                        ? "bg-destructive-soft text-destructive-soft-foreground"
                        : isLow
                          ? "bg-warning-soft text-warning-soft-foreground"
                          : "bg-success-soft text-success-soft-foreground"
                    }`}
                  >
                    {isOut
                      ? t("pos.out")
                      : isLow
                        ? t("pos.low2", { round: Math.round(item.stock) })
                        : Math.round(item.stock).toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function ClearProductSearchSection({ setSearchTerm }: { setSearchTerm: (v: string) => void }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <button
      type="button"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-muted-foreground hover:bg-muted"
      onClick={() => setSearchTerm("")}
      aria-label={t("pos.posMobileProductPicker.clearProductSearch")}
    >
      ×
    </button>
  );
}
