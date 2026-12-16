// Extracted from ./PriceListTable.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PosPriceListModel } from "./usePosPriceListModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PriceColumnHeadings({ model }: { model: PosPriceListModel }) {
  const { isAllMode, showCostPrice, columnHeaders } = model;
  const { t } = useModuleTranslation(posCatalog);
  return (
    <TableHeader>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="text-xs">
          <span className="sm:hidden">{t("pos.priceListTable.itemName")}</span>
          <span className="hidden sm:inline">{columnHeaders.render("item", "desktop")}</span>
        </TableHead>
        {showCostPrice && (
          <TableHead className="text-xs text-end hidden sm:table-cell w-32">
            {t("pos.priceListTable.costPrice")}
          </TableHead>
        )}
        {showCostPrice && (
          <TableHead className="text-xs text-end hidden sm:table-cell w-32">
            {t("pos.priceListTable.offloadingCost")}
          </TableHead>
        )}

        {/* All-mode: one column per visible master */}
        {isAllMode &&
          model.visibleMasters.map((m) => (
            <TableHead key={m.id} className="text-xs text-end w-40">
              {m.name}
            </TableHead>
          ))}

        {isAllMode && (
          <TableHead className="text-xs text-end w-32">
            <span className="sm:hidden">{t("pos.priceListTable.totalQty")}</span>
            <span className="hidden sm:inline">{columnHeaders.render("quantity", "desktop")}</span>
          </TableHead>
        )}

        {/* Actual sales history for the selected location and date range. */}
        {!isAllMode && (
          <TableHead className="text-xs text-end w-32">{t("pos.priceListTable.highestPriceSold")}</TableHead>
        )}
        {!isAllMode && (
          <TableHead className="text-xs text-end w-32">{t("pos.priceListTable.lowestPriceSold")}</TableHead>
        )}
        {!isAllMode && <TableHead className="text-xs text-end w-28">{t("pos.priceListTable.qtySold")}</TableHead>}

        {/* Single-location mode: one editable Selling Price column */}
        {!isAllMode && <TableHead className="text-xs text-end w-48">{t("pos.priceListTable.sellingPrice")}</TableHead>}

        {!isAllMode && (
          <TableHead className="text-xs text-end hidden sm:table-cell w-28">
            {columnHeaders.render("quantity", "desktop")}
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
  );
}
