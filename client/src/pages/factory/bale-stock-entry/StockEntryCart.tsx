import { useCallback } from "react";
import { Trash2, Plus, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  ResponsiveDataList,
  ResponsiveDataListActions,
  ResponsiveDataListEmpty,
  ResponsiveDataListField,
  ResponsiveDataListFields,
  ResponsiveDataListHeader,
  ResponsiveDataListItem,
  ResponsiveDataListTitle,
} from "@/components/ui/responsive-data-list";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useIsMobile } from "@/hooks/use-mobile";
import { BaleLogoPickerPopover } from "./BaleLogoPickerPopover";
import { StockEntryCartTable, type CartItem, type WorkerOption, type CustomerOption } from "./StockEntryCartTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function StockEntryCart({
  cart,
  onUpdateQty,
  onSetQty,
  onUpdateWeight,
  onRemoveItem,
  onAssignWorker,
  onSetLogoOverride,
  allCustomers,
  logoPickerOpen,
  onLogoPickerOpenChange,
  filteredWorkers,
}: {
  cart: CartItem[];
  workers: WorkerOption[];
  workerCategoryFilter: string;
  onUpdateQty: (productId: number, delta: number) => void;
  onSetQty: (productId: number, qty: number) => void;
  onUpdateWeight: (productId: number, weight: number) => void;
  onRemoveItem: (productId: number) => void;
  onAssignWorker: (productId: number, workerId: number | null) => void;
  onSetLogoOverride: (productId: number, logoId: number | null) => void;
  allCustomers: CustomerOption[];
  logoPickerOpen: number | null;
  onLogoPickerOpenChange: (productId: number | null) => void;
  filteredWorkers: WorkerOption[];
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  // Landscape phones are wider than md but still get the card list (same rule as the phone shell).
  const isPhoneLayout = useErpPhoneLayout();
  const isMobile = useIsMobile() || isPhoneLayout;

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, productId: number, col: "qty" | "weight") => {
      const rowIndex = cart.findIndex((i) => i.productId === productId);
      if (rowIndex === -1) return;

      if (e.key === "ArrowDown") {
        const next = cart[rowIndex + 1];

        moveCartFocus(next, e, col);
      } else if (e.key === "ArrowUp") {
        const prev = cart[rowIndex - 1];
        if (prev) {
          e.preventDefault();
          const selector =
            col === "qty"
              ? `[data-testid="input-qty-${prev.productId}"]`
              : `[data-testid="input-weight-${prev.productId}"]`;
          (document.querySelector(selector) as HTMLInputElement | null)?.focus();
        }
      } else if (e.key === "ArrowRight" && col === "qty") {
        e.preventDefault();
        (document.querySelector(`[data-testid="input-weight-${productId}"]`) as HTMLInputElement | null)?.focus();
      } else if (e.key === "ArrowLeft" && col === "weight") {
        e.preventDefault();
        (document.querySelector(`[data-testid="input-qty-${productId}"]`) as HTMLInputElement | null)?.focus();
      }
    },
    [cart]
  );

  return (
    <div className="stock-entry-cart min-w-0 max-w-full" data-factory-stock-entry-cart="true">
      {isMobile ? (
        <div className="md:hidden phone-land:block">
          {cart.length === 0 ? (
            <ResponsiveDataListEmpty>{t("factory-production.noItemsAddedYet")}</ResponsiveDataListEmpty>
          ) : (
            <ResponsiveDataList aria-label={t("factory-production.balesReadyForStock")}>
              {cart.map((item) => (
                <ResponsiveDataListItem key={item.productId} data-testid={`card-cart-${item.productId}`}>
                  <ResponsiveDataListHeader>
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <span className="text-[11px] font-bold text-primary">{item.product?.grade || "STK"}</span>
                      </div>
                      <ResponsiveDataListTitleSection item={item} />
                    </div>
                  </ResponsiveDataListHeader>

                  <ResponsiveDataListFields>
                    <ResponsiveDataListField
                      label={t("factory-production.baleQuantity")}
                      className="min-[420px]:col-span-2"
                    >
                      <div className="grid grid-cols-[2.75rem_minmax(4rem,1fr)_2.75rem] items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-11 w-11 rounded-lg"
                          onClick={() => onUpdateQty(item.productId, -1)}
                          aria-label={t("factory-production.decreaseQuantityFor", { name: String(item.product?.name) })}
                          data-testid={`button-qty-minus-${item.productId}-mobile`}
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <NumericInput
                          inputMode="numeric"
                          min={0}
                          value={item.qty}
                          onChange={(e) => onSetQty(item.productId, parseInt(e.target.value) || 0)}
                          className="h-11 min-w-0 text-center text-base font-bold"
                          aria-label={t("factory-production.quantityFor", { name: String(item.product?.name) })}
                          data-testid={`input-qty-${item.productId}-mobile`}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-11 w-11 rounded-lg"
                          onClick={() => onUpdateQty(item.productId, 1)}
                          aria-label={t("factory-production.increaseQuantityFor", { name: String(item.product?.name) })}
                          data-testid={`button-qty-plus-${item.productId}-mobile`}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </ResponsiveDataListField>

                    <ResponsiveDataListField label={t("factory-production.kilogramsPerBale")}>
                      <div className="flex items-center gap-2">
                        <NumericInput
                          inputMode="decimal"
                          min={0}
                          step="0.1"
                          value={item.weightPerBaleKg}
                          onChange={(e) => onUpdateWeight(item.productId, parseFloat(e.target.value) || 0)}
                          className="h-11 min-w-0 text-base font-medium"
                          aria-label={t("factory-production.kilogramsPerBaleFor", { name: String(item.product?.name) })}
                          data-testid={`input-weight-${item.productId}-mobile`}
                        />
                        <span className="shrink-0 text-xs font-medium uppercase text-muted-foreground">
                          {t("factory-production.kg5")}
                        </span>
                      </div>
                    </ResponsiveDataListField>

                    <ResponsiveDataListField label={t("factory-production.finalizedBy")}>
                      <Select
                        value={item.finalizedBy ? String(item.finalizedBy) : "none"}
                        onValueChange={(val) => onAssignWorker(item.productId, val === "none" ? null : parseInt(val))}
                      >
                        <SelectTrigger
                          className="min-h-11 w-full text-sm"
                          data-testid={`select-worker-${item.productId}-mobile`}
                        >
                          <SelectValue placeholder={t("factory-production.selectWorker")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{t("factory-production.unassigned")}</SelectItem>
                          {filteredWorkers.map((w) => (
                            <SelectItem key={w.id} value={String(w.id)}>
                              {w.fullName || w.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </ResponsiveDataListField>

                    <ResponsiveDataListField label={t("factory-production.customerLogo")}>
                      <div className="flex min-h-11 items-center">
                        <BaleLogoPickerPopover
                          productId={item.productId}
                          overrideLogoId={item.overrideLogoId}
                          allCustomers={allCustomers}
                          onSelect={(logoId) => onSetLogoOverride(item.productId, logoId)}
                          open={logoPickerOpen === item.productId}
                          onOpenChange={(open) => onLogoPickerOpenChange(open ? item.productId : null)}
                        />
                      </div>
                    </ResponsiveDataListField>
                  </ResponsiveDataListFields>

                  <ResponsiveDataListActions className="min-[360px]:grid-cols-1">
                    <Button
                      type="button"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onRemoveItem(item.productId)}
                      data-testid={`button-remove-item-${item.productId}-mobile`}
                    >
                      <Trash2 className="me-2 h-4 w-4" />
                      {t("factory-production.removeItem")}
                    </Button>
                  </ResponsiveDataListActions>
                </ResponsiveDataListItem>
              ))}
            </ResponsiveDataList>
          )}
        </div>
      ) : (
        <StockEntryCartTable
          cart={cart}
          onUpdateQty={onUpdateQty}
          onSetQty={onSetQty}
          handleCellKeyDown={handleCellKeyDown}
          onUpdateWeight={onUpdateWeight}
          onAssignWorker={onAssignWorker}
          filteredWorkers={filteredWorkers}
          allCustomers={allCustomers}
          onSetLogoOverride={onSetLogoOverride}
          logoPickerOpen={logoPickerOpen}
          onLogoPickerOpenChange={onLogoPickerOpenChange}
          onRemoveItem={onRemoveItem}
        />
      )}
    </div>
  );
}

function moveCartFocus(next: CartItem, e: React.KeyboardEvent<HTMLInputElement>, col: "qty" | "weight") {
  if (next) {
    e.preventDefault();
    const selector =
      col === "qty" ? `[data-testid="input-qty-${next.productId}"]` : `[data-testid="input-weight-${next.productId}"]`;
    (document.querySelector(selector) as HTMLInputElement | null)?.focus();
  }
}

function ResponsiveDataListTitleSection({ item }: { item: CartItem }) {
  return (
    <div className="min-w-0">
      <ResponsiveDataListTitle className="text-base">{item.product?.name}</ResponsiveDataListTitle>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
        <code className="max-w-full break-all rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
          {item.product?.articleCode || item.product?.code}
        </code>
        {item.product?.categoryName && (
          <Badge variant="outline" className="h-auto max-w-full whitespace-normal py-0.5 text-[11px]">
            {item.product.categoryName}
          </Badge>
        )}
      </div>
    </div>
  );
}
