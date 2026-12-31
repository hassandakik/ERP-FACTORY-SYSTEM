import { BeirutStockCell, BeirutStockHeader } from "./mhd/BeirutStock";
import type { MhdFactoryLink } from "@shared/mhdInventory";
import type Decimal from "decimal.js";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { companyStockAverageCost, companyStockValue, type companyStockRows } from "./companyStockRows";
import {
  stockHeaderClass,
  stockHeaderRowClass,
  stockNameCellClass,
  stockNameHeaderClass,
  stockNumberHeaderClass,
  stockQuantityCellClass,
} from "./stockViewPresentation";

export type CompanyStockRow = ReturnType<typeof companyStockRows>[number];
export type CompanyStockColumn = { key: string; company?: string; name: string };

/** The locations shown, and whether every company answered and costs may be shown. */
interface ShownColumns {
  visible: CompanyStockColumn[];
  complete: boolean;
  canViewCosts: boolean;
  showFactory?: boolean;
}

export const rowTotal = (row: CompanyStockRow, visible: CompanyStockColumn[]) =>
  visible.reduce((sum, c) => sum + (row.quantities.get(c.key) ?? 0), 0);

export function CompanyStockTableHead({
  columns: { visible, complete, canViewCosts, showFactory },
}: {
  columns: ShownColumns;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <thead className={stockHeaderClass}>
      <tr className={stockHeaderRowClass}>
        <th scope="col" className={stockNameHeaderClass + " w-[clamp(15rem,30vw,27rem)]"}>
          {t("location-inventory.itemName")}
        </th>
        {visible.map((c) => (
          <th scope="col" key={c.key} className={stockNumberHeaderClass}>
            <span className="block text-xs">{c.company}</span>
            {c.name}
          </th>
        ))}
        {complete && (
          <th scope="col" className={stockNumberHeaderClass + " border-s"}>
            {t("location-inventory.totalQuantity")}
          </th>
        )}
        {canViewCosts && (
          <>
            <th scope="col" className={stockNumberHeaderClass}>
              {t("location-inventory.avgCost")}
            </th>
            <th scope="col" className={stockNumberHeaderClass}>
              {t("location-inventory.totalValue2")}
            </th>
          </>
        )}
        {showFactory && <BeirutStockHeader />}
      </tr>
    </thead>
  );
}

/** What one location holds; faint when the item is not kept there. */
function QuantityCell({ quantity, text }: { quantity: number | undefined; text: string }) {
  const negative = quantity !== undefined && quantity < 0;
  const tone = quantity === undefined ? "opacity-30" : negative ? "text-destructive-soft-foreground" : undefined;
  return (
    <td className={stockQuantityCellClass}>
      <span className={tone}>{text}</span>
    </td>
  );
}

export function CompanyStockRowCells({
  row,
  columns: { visible, complete, canViewCosts, showFactory },
  show,
  showMoney,
  factoryLink,
}: {
  row: CompanyStockRow;
  columns: ShownColumns;
  show: (value: number | undefined) => string;
  showMoney: (value: Decimal | undefined) => string;
  factoryLink?: MhdFactoryLink;
}) {
  const locationKeys = visible.map((column) => column.key);
  const avgCost = canViewCosts ? companyStockAverageCost(row, locationKeys) : undefined;
  const value = canViewCosts ? companyStockValue(row, locationKeys) : undefined;
  return (
    <tr className="transition-colors hover-elevate" data-testid="company-stock-item-row">
      <th scope="row" className={stockNameCellClass + " text-start"}>
        <div className="w-[clamp(15rem,30vw,27rem)] whitespace-normal break-words">{[...row.names].join(" / ")}</div>
      </th>
      {visible.map((c) => (
        <QuantityCell key={c.key} quantity={row.quantities.get(c.key)} text={show(row.quantities.get(c.key))} />
      ))}
      {complete && (
        <td className="px-4 py-2 text-end font-mono font-semibold whitespace-nowrap border-s">
          {show(rowTotal(row, visible))}
        </td>
      )}
      {canViewCosts && (
        <>
          <td className="px-4 py-2 text-end font-mono text-muted-foreground whitespace-nowrap">{showMoney(avgCost)}</td>
          <td className="px-4 py-2 text-end font-mono font-medium whitespace-nowrap">
            <span className={value?.lt(0) ? "text-destructive-soft-foreground" : undefined}>{showMoney(value)}</span>
          </td>
        </>
      )}
      {showFactory && <BeirutStockCell value={factoryLink === "conflict" ? factoryLink : factoryLink?.quantity} />}
    </tr>
  );
}
