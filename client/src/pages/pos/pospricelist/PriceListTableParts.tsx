// Extracted from ./PriceListTable.tsx
import { useEffect } from "react";
import { Check, EyeOff, Pencil, Tag, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageState } from "@/components/ui/page-state";
import { NumericInput } from "@/components/ui/numeric-input";
import { TableCell } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { PriceListRow } from "./types";
import type { PosPriceListModel } from "./usePosPriceListModel";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/**
 * The editor is only mounted for the cell that `editingItem` points at, so the
 * mutation's pending flag alone reproduces the original per-cell isSaving.
 */
function PriceEditor({
  model,
  editingItem,
  testIdSuffix,
  width,
}: {
  model: PosPriceListModel;
  editingItem: NonNullable<PosPriceListModel["editingItem"]>;
  testIdSuffix: string;
  width: string;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const isSaving = model.updatePriceMutation.isPending;
  // Enter and the arrow keys open the next cell while the last price is still
  // being saved, when its field cannot take the focus yet.
  const { inputRef } = model;
  useEffect(() => {
    if (!isSaving) inputRef.current?.focus();
  }, [isSaving, inputRef]);
  return (
    <div className="flex items-center justify-end gap-1">
      <NumericInput
        ref={inputRef}
        data-testid={`input-price-${testIdSuffix}`}
        aria-label={t("pos.priceListTableParts.sellingPrice")}
        step="0.01"
        className={cn(width, "h-8 text-end tabular-nums")}
        defaultValue={editingItem.value}
        onChange={(e) => {
          // Keep the browser in charge of the draft value while typing. Updating
          // `editingItem` state on every keystroke retriggers the model's focus/
          // select effect, which selects the entire field and makes each next
          // digit replace the previous one. The editor owns this object for the
          // lifetime of the active cell, so mutating its draft value keeps save,
          // blur, and keyboard navigation reading the latest value without a
          // rerender/select cycle.
          editingItem.value = e.target.value;
        }}
        onKeyDown={model.handleKeyDown}
        onBlur={model.handleBlur}
        disabled={isSaving}
      />
      <Button
        size="icon"
        variant="ghost"
        onMouseDown={(e) => e.preventDefault()}
        onClick={model.commitEdit}
        disabled={isSaving}
        aria-label={t("pos.priceListTableParts.savePrice")}
        data-testid={`button-save-price-${testIdSuffix}`}
      >
        <Check className="w-3.5 h-3.5 text-success-soft-foreground" aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        onMouseDown={(e) => e.preventDefault()}
        onClick={model.cancelEdit}
        disabled={isSaving}
        aria-label={t("pos.priceListTableParts.cancelPriceEdit")}
        data-testid={`button-cancel-price-${testIdSuffix}`}
      >
        <X className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
      </Button>
    </div>
  );
}

export function MasterPriceCells({ model, item }: { model: PosPriceListModel; item: PriceListRow }) {
  const { t } = useModuleTranslation(posCatalog);
  const { canEditPrices: canEdit, editingItem, formatAmount } = model;
  return (
    <>
      {model.visibleMasters.map((m) => {
        const price = model.masterPriceFor(item, m.id);
        const editing =
          editingItem?.stockItemId === item.stockItemId && editingItem.locationId === m.id ? editingItem : null;
        return (
          <TableCell key={m.id} className="text-end">
            {editing ? (
              <PriceEditor
                model={model}
                editingItem={editing}
                testIdSuffix={`${item.stockItemId}-${m.id}`}
                width="w-24"
              />
            ) : (
              <div
                className={cn(
                  "flex items-center justify-end gap-1.5 group/cell",
                  canEdit && "cursor-pointer rounded-md px-2 py-1 hover-elevate"
                )}
                {...activationProps(() => canEdit && model.startEdit(item.stockItemId, m.id, price))}
                title={canEdit ? t("pos.clickToEditPrice", { name: m.name }) : undefined}
                data-testid={`cell-price-${item.stockItemId}-${m.id}`}
              >
                <span className="font-semibold tabular-nums">
                  {price && parseFloat(price) > 0 ? formatAmount(parseFloat(price)) : "—"}
                </span>
                {canEdit && (
                  <Pencil className="w-3 h-3 text-muted-foreground opacity-40 md:opacity-0 md:group-hover/cell:opacity-60 transition-opacity shrink-0" />
                )}
              </div>
            )}
          </TableCell>
        );
      })}
    </>
  );
}

export function SingleLocationPriceCell({ model, item }: { model: PosPriceListModel; item: PriceListRow }) {
  const { t } = useModuleTranslation(posCatalog);

  const { canEditPrices: canEdit, editingItem, formatAmount, selectedLocationId } = model;
  const editing = editingItem?.stockItemId === item.stockItemId ? editingItem : null;
  return (
    <TableCell className="text-end">
      {editing ? (
        <PriceEditor model={model} editingItem={editing} testIdSuffix={`${item.stockItemId}`} width="w-28" />
      ) : (
        <div
          className={cn(
            "flex items-center justify-end gap-1.5",
            canEdit && "group cursor-pointer rounded-md px-2 py-1 hover-elevate"
          )}
          data-testid={`cell-price-${item.stockItemId}`}
          {...activationProps(
            () =>
              canEdit &&
              selectedLocationId != null &&
              model.startEdit(item.stockItemId, selectedLocationId, item.sellingPrice)
          )}
          title={canEdit ? t("pos.clickToEditPrice2") : undefined}
        >
          <span className="font-semibold tabular-nums">
            {item.sellingPrice ? formatAmount(parseFloat(item.sellingPrice)) : "—"}
          </span>
          {!item.hasCustomPrice && item.sellingPrice && (
            <Badge variant="secondary" className="text-xs hidden sm:inline-flex">
              {t("pos.priceListTableParts.base")}
            </Badge>
          )}
          {canEdit && (
            <Pencil className="w-3 h-3 text-muted-foreground opacity-40 md:opacity-0 md:group-hover:opacity-60 touch:opacity-60 transition-opacity shrink-0" />
          )}
        </div>
      )}
    </TableCell>
  );
}

export function StatsBar({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);

  const { locationPricedList, unpricedCount } = model;
  if (locationPricedList.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-3 mb-4">
      <div className="rounded-lg border bg-muted/40 px-4 py-2 flex items-center gap-3">
        <Tag className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground leading-none mb-0.5">{t("pos.priceListTableParts.totalItems")}</p>
          <p className="text-base font-semibold leading-none">{locationPricedList.length}</p>
        </div>
      </div>
      <div className="rounded-lg border bg-muted/40 px-4 py-2 flex items-center gap-3">
        <Check className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground leading-none mb-0.5">{t("pos.priceListTableParts.priced")}</p>
          <p className="text-base font-semibold leading-none">{locationPricedList.length - unpricedCount}</p>
        </div>
      </div>
      {unpricedCount > 0 && (
        <div className="rounded-lg border bg-warning-soft border-warning-soft-border px-4 py-2 flex items-center gap-3">
          <EyeOff className="w-4 h-4 text-warning-soft-foreground shrink-0" />
          <div>
            <p className="text-xs text-warning-soft-foreground leading-none mb-0.5">
              {t("pos.priceListTableParts.unpriced")}
            </p>
            <p className="text-base font-semibold leading-none text-warning-soft-foreground">{unpricedCount}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function EmptyState({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);
  const { showUnpriced, search, hiddenUnpricedGroups, unpricedByGroup, groupFilter } = model;
  const message =
    showUnpriced && !search && hiddenUnpricedGroups.size === unpricedByGroup.length
      ? t("pos.allGroupsHiddenClick")
      : showUnpriced && !search
        ? t("pos.allItemsArePriced")
        : search || groupFilter !== "all" || showUnpriced
          ? t("pos.noItemsMatchYour2")
          : t("pos.noItemsFound");
  return (
    <PageState
      title={message}
      icon={Tag}
      className="min-h-48"
      actionLabel={search || groupFilter !== "all" || showUnpriced ? t("pos.clearFilters") : undefined}
      onAction={model.clearFilters}
      actionVariant="ghost"
    />
  );
}
