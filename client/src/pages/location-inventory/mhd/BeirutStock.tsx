/** The Beirut Factory column: current bales in hand, a reference beside the ERP's own stock. */
import { formatQuantity } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";
import type { MhdMatches } from "@shared/mhdInventory";

type Stock = NonNullable<MhdMatches["beirutStock"]>;
type StockValue = Stock[number] | undefined;

export function BeirutStockHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <th className="px-3 text-end whitespace-nowrap" title={t("location-inventory.beirutFactoryHelp")} scope="col">
      {t("location-inventory.beirutFactory")}
      <span className="block text-xs font-normal">{t("location-inventory.stockInHandBl")}</span>
    </th>
  );
}

function matchTitle(value: StockValue) {
  if (value === "conflict") return locationInventoryText("location-inventory.conflictingCodes");
  if (value === undefined) return locationInventoryText("location-inventory.noMatch");
  return locationInventoryText("location-inventory.beirutFactoryBl");
}

export function BeirutStockCell({
  value,
  total,
  partial,
  title,
}: {
  value?: StockValue;
  total?: number;
  partial?: boolean;
  title?: string;
}) {
  const single = typeof value === "number" ? formatQuantity(value) : "—";
  return (
    <td title={title ?? matchTitle(value)} className="px-3 text-end font-semibold tabular-nums text-primary">
      {total === undefined ? single : formatQuantity(total) + (partial ? "*" : "")}
    </td>
  );
}

/** The sum over the shown rows; starred when some of them have no single match. */
export function BeirutStockTotalCell({ stock, rows }: { stock: Stock; rows: { stockItemId: number }[] }) {
  const counts = rows.flatMap((row) => {
    const quantity = stock[row.stockItemId];
    return typeof quantity === "number" ? [quantity] : [];
  });
  return (
    <BeirutStockCell
      total={counts.length ? counts.reduce((a, b) => a + b, 0) : undefined}
      partial={counts.length !== rows.length}
      title={locationInventoryText("location-inventory.matchedItemsOf", { matched: counts.length, count: rows.length })}
    />
  );
}
