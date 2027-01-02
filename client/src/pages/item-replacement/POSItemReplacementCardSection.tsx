// Extracted from ./POSItemReplacement.tsx to keep that module under the source-size cap.
import type { ReplacementCandidate } from "@/pages/item-replacement/POSItemReplacementTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { NumericInput } from "@/components/ui/numeric-input";
import { DataTable } from "@/components/ui/data-table";

import { displayMoney, displayQty } from "./POSItemReplacementTypes";
import { usePOSItemReplacementState } from "./usePOSItemReplacementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemReplacementCatalog, itemReplacementText, ItemReplacementMessage } from "@/i18n/catalog/item-replacement";

type POSItemReplacementRow = {
  row: ReplacementCandidate;
  rawReplacement: string;
  replacementQty: number;
  soldQty: number;
  isInvalid: boolean;
  remaining: number;
  renderLastSoldPrice: () => React.JSX.Element;
};

function pOSItemReplacementCardSectionColumns({
  updateQty,
  replacementItem,
}: {
  updateQty: (row: ReplacementCandidate, value: string) => void;
  replacementItem: { id: number; name: string } | null;
}): DataTableColumn<POSItemReplacementRow>[] {
  return [
    {
      id: "date",
      header: itemReplacementText("item-replacement.date"),
      className: "whitespace-nowrap text-sm",
      cell: ({ row }) => row.voucherDate,
    },
    {
      id: "posVoucher",
      header: itemReplacementText("item-replacement.posVoucher"),
      cell: ({ row }) => (
        <>
          <div className="font-medium text-sm">{row.voucherNumber}</div>
          <div className="text-xs text-muted-foreground truncate max-w-[280px]">
            {row.description || <ItemReplacementMessage k="item-replacement.posSale" />}
          </div>
        </>
      ),
    },
    {
      id: "soldQty",
      header: itemReplacementText("item-replacement.soldQty"),
      numeric: true,
      className: "font-mono font-medium",
      cell: ({ row }) => displayQty(row.quantity),
    },
    {
      id: "posPrice",
      header: itemReplacementText("item-replacement.posPrice"),
      numeric: true,
      className: "font-mono",
      cell: ({ row }) => displayMoney(row.sellingPrice),
    },
    {
      id: "newItemLastSold",
      header: itemReplacementText("item-replacement.newItemLastSold"),
      align: "end",
      cell: ({ renderLastSoldPrice }) => renderLastSoldPrice(),
    },
    {
      id: "replaceQty",
      header: itemReplacementText("item-replacement.replaceQty"),
      headerClassName: "text-end w-[150px]",
      cell: ({ row, rawReplacement, soldQty, isInvalid }) => (
        <div className="space-y-1">
          <NumericInput
            min="0"
            max={row.quantity}
            step="0.001"
            inputMode="decimal"
            value={rawReplacement}
            onChange={(event) => updateQty(row, event.target.value)}
            placeholder="0"
            className={`text-end font-mono ${isInvalid ? "border-destructive focus-visible:ring-destructive" : ""}`}
            data-testid={`input-pos-replacement-qty-${row.saleItemId}`}
          />
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={() => updateQty(row, "1")}
              disabled={soldQty < 1}
            >
              1
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={() => updateQty(row, row.quantity)}
            >
              <ItemReplacementMessage k="item-replacement.all" />
            </Button>
          </div>
          {isInvalid && (
            <p className="text-[11px] text-destructive text-end">
              <ItemReplacementMessage k="item-replacement.max" params={{ displayQty: displayQty(row.quantity) }} />
            </p>
          )}
        </div>
      ),
    },
    {
      id: "oldItemLeft",
      header: itemReplacementText("item-replacement.oldItemLeft"),
      numeric: true,
      className: "font-mono",
      cell: ({ replacementQty, remaining }) => (
        <>
          {displayQty(remaining)}
          {replacementQty > 0 && replacementItem && (
            <div className="text-[11px] text-muted-foreground mt-1">
              +{displayQty(replacementQty)} → {replacementItem.name}
            </div>
          )}
        </>
      ),
    },
  ];
}

export function POSItemReplacementCardSection({
  candidatesLoading,
  locationId,
  replaceQuantities,
  replacementItem,
  replacementLastSoldPrice,
  replacementLastSoldPriceLoading,
  rows,
  selectedReplacements,
  setReplaceQuantities,
  sourceItem,
  updateQty,
}: Pick<
  ReturnType<typeof usePOSItemReplacementState>,
  | "candidatesLoading"
  | "locationId"
  | "replaceQuantities"
  | "replacementItem"
  | "replacementLastSoldPrice"
  | "replacementLastSoldPriceLoading"
  | "rows"
  | "selectedReplacements"
  | "setReplaceQuantities"
  | "sourceItem"
  | "updateQty"
>) {
  const { t } = useModuleTranslation(itemReplacementCatalog);
  return (
    <section className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS)}>
      <div className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">{t("item-replacement.matchingSales")}</h2>
            <p className="text-xs text-muted-foreground mt-1">{t("item-replacement.enterAReplacementQuantity")}</p>
          </div>
          {selectedReplacements.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setReplaceQuantities({})}>
              <X className="h-3.5 w-3.5 me-1.5" />
              {t("item-replacement.clearQuantities")}
            </Button>
          )}
        </div>
      </div>
      <div>
        {!locationId || !sourceItem ? (
          <div className="py-16 text-center text-sm text-muted-foreground px-4">
            {t("item-replacement.chooseALocationAnd")}
          </div>
        ) : candidatesLoading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("item-replacement.loadingMatchingPosSales")}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground px-4">
            {t("item-replacement.noMatchingSalesFound")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <DataTable
              columns={pOSItemReplacementCardSectionColumns({ updateQty, replacementItem })}
              rows={rows.map((row) => {
                const rawReplacement = replaceQuantities[row.saleItemId] ?? "";
                const replacementQty = Number(rawReplacement || 0);
                const soldQty = Number(row.quantity);
                const isInvalid = Number.isFinite(replacementQty) && replacementQty > soldQty;
                const remaining = Math.max(0, soldQty - (Number.isFinite(replacementQty) ? replacementQty : 0));
                const renderLastSoldPrice = () =>
                  !replacementItem ? (
                    <span className="text-xs text-muted-foreground">—</span>
                  ) : replacementLastSoldPriceLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin ms-auto" />
                  ) : replacementLastSoldPrice === null ? (
                    <span className="text-xs text-muted-foreground">{t("item-replacement.noPriorSale")}</span>
                  ) : (
                    <span className="font-mono">{displayMoney(replacementLastSoldPrice)}</span>
                  );
                return { row, rawReplacement, replacementQty, soldQty, isInvalid, remaining, renderLastSoldPrice };
              })}
              rowKey={({ row }) => row.saleItemId}
              rowProps={({ replacementQty }) => ({ className: replacementQty > 0 ? "bg-muted/40" : undefined })}
            />
          </div>
        )}
      </div>
    </section>
  );
}
