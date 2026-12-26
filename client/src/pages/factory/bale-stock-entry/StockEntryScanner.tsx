import { memo, useLayoutEffect, useRef, useState } from "react";
import { ScanLine, AlertCircle, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { FactoryMobileScannerPanel, FactoryMobileStatus } from "@/components/ui/factory-mobile";
import type { FactoryBaleProduct } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

interface StockEntryScannerProps {
  scanRef: React.RefObject<HTMLInputElement | null>;
  scanInput: string;
  onScanInputChange: (val: string) => void;
  onScanKeyDown: (e: React.KeyboardEvent) => void;
  onCameraScan: (barcode: string) => void;
  scanError: string;
  showDropdown: boolean;
  filteredProducts: FactoryBaleProduct[];
  onSelectProduct: (product: FactoryBaleProduct) => void;
}

const ProductOption = memo(function ProductOption({
  product: p,
  active,
  onSelectProduct,
}: {
  product: FactoryBaleProduct;
  active: boolean;
  onSelectProduct: (product: FactoryBaleProduct) => void;
}) {
  return (
    <button
      id={`factory-product-option-${p.id}`}
      type="button"
      role="option"
      aria-selected={active}
      className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 border-b px-3 py-3 text-start transition-colors last:border-0 sm:px-4 sm:py-2.5 ${
        active ? "bg-primary/10" : "hover:bg-muted/50"
      }`}
      onClick={() => onSelectProduct(p)}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
            active ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"
          }`}
        >
          {p.articleCode || p.code || "STK"}
        </span>
        <span className="min-w-0">
          <span className="block wrap-break-word text-sm font-bold">{p.name}</span>
          {p.nameAr && (
            <span dir="rtl" className="block wrap-break-word text-xs text-muted-foreground">
              {p.nameAr}
            </span>
          )}
          <span className="block break-all font-mono text-xs text-muted-foreground">{p.articleCode || p.code}</span>
        </span>
      </span>
      <Plus className={`h-5 w-5 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
    </button>
  );
});

export function StockEntryScanner({
  scanRef,
  scanInput,
  onScanInputChange,
  onScanKeyDown,
  onCameraScan,
  scanError,
  showDropdown,
  filteredProducts,
  onSelectProduct,
}: StockEntryScannerProps) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const [selection, setSelection] = useState<{ query: string; productId: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = "factory-stock-entry-product-results";
  const errorId = "factory-stock-entry-scan-error";
  const isOpen = showDropdown && filteredProducts.length > 0;
  const activeIndex =
    isOpen && selection?.query === scanInput ? filteredProducts.findIndex((p) => p.id === selection.productId) : -1;

  // Keep the highlighted option visible immediately, scrolling only the results
  // panel (not its surrounding page), even while an arrow key is held down.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!isOpen || !list) return;
    if (activeIndex < 0) {
      list.scrollTop = 0;
      return;
    }

    const item = list.children.item(activeIndex);
    if (!item) return;
    const listTop = list.getBoundingClientRect().top + list.clientTop;
    const listBottom = listTop + list.clientHeight;
    const itemRect = item.getBoundingClientRect();
    if (itemRect.top < listTop) {
      list.scrollTop += itemRect.top - listTop;
    } else if (itemRect.bottom > listBottom) {
      list.scrollTop += itemRect.bottom - listBottom;
    }
  }, [activeIndex, isOpen, scanInput, filteredProducts]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setSelection((previous) => {
        const index =
          previous?.query === scanInput ? filteredProducts.findIndex((p) => p.id === previous.productId) : -1;
        const next = Math.max(0, Math.min(index + delta, filteredProducts.length - 1));
        return { query: scanInput, productId: filteredProducts[next].id };
      });
      return;
    }

    if (isOpen && (e.key === "Enter" || e.key === "Tab")) {
      const code = scanInput.trim().toLowerCase();
      const exactCode = filteredProducts.find(
        (p) => p.articleCode?.toLowerCase() === code || p.code?.toLowerCase() === code
      );
      const target = activeIndex >= 0 ? filteredProducts[activeIndex] : (exactCode ?? filteredProducts[0]);
      if (target) {
        e.preventDefault();
        setSelection(null);
        onSelectProduct(target);
        return;
      }
    }

    if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      setSelection(null);
      return;
    }

    onScanKeyDown(e);
  };

  return (
    <div className="stock-entry-scanner">
      <FactoryMobileScannerPanel>
        <label
          htmlFor="factory-stock-entry-scan"
          className="stock-entry-scanner-label mb-3 flex items-center gap-2 text-sm font-bold"
        >
          {tNode("factory-production.scanArticleCodeOr", {
            span: <ScanLineSection />,
          })}
        </label>
        <MobileBarcodeScanner onScan={onCameraScan} className="stock-entry-camera mb-3" />
        <div className="relative group">
          <div className="pointer-events-none absolute inset-y-0 start-3 flex items-center">
            <ScanLine className="h-5 w-5 text-muted-foreground transition-colors group-focus-within:text-primary" />
          </div>
          <Input
            id="factory-stock-entry-scan"
            ref={scanRef as React.RefObject<HTMLInputElement>}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-activedescendant={
              activeIndex >= 0 ? `factory-product-option-${filteredProducts[activeIndex]?.id}` : undefined
            }
            aria-invalid={Boolean(scanError)}
            aria-describedby={scanError ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="done"
            placeholder={t("factory-production.scanCodeOrType")}
            value={scanInput}
            onChange={(e) => {
              setSelection(null);
              onScanInputChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            className="stock-entry-scan-input h-12 rounded-xl border-2 ps-11 text-base shadow-xs transition-all focus-visible:ring-primary/20 sm:h-12"
            data-testid="input-scan-product"
          />

          {scanError && (
            <FactoryMobileStatus
              id={errorId}
              className="mt-2 flex items-start gap-2 border-destructive/40 bg-destructive/5 text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 wrap-break-word">{scanError}</span>
            </FactoryMobileStatus>
          )}

          {isOpen && (
            <div
              id={listId}
              ref={listRef}
              role="listbox"
              aria-label={t("factory-production.matchingBaleProducts")}
              className="stock-entry-results relative z-10 mt-2 max-h-72 w-full overflow-y-auto overscroll-contain rounded-xl border bg-background shadow-xl max-sm:max-h-[min(20rem,45dvh)]"
              style={{ scrollBehavior: "auto" }}
            >
              {filteredProducts.map((p, idx) => (
                <ProductOption key={p.id} product={p} active={idx === activeIndex} onSelectProduct={onSelectProduct} />
              ))}
            </div>
          )}
        </div>
      </FactoryMobileScannerPanel>
    </div>
  );
}

function ScanLineSection() {
  return (
    <span
      className="stock-entry-label-icon inline-flex h-8 w-8 items-center justify-center rounded-lg"
      aria-hidden="true"
    >
      <ScanLine className="h-4 w-4" />
    </span>
  );
}
