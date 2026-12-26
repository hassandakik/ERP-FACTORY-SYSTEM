import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

type MovementSales = { outwardQty: number; outwardValue: number; soldQty?: number; soldValue?: number };
type SalesCellsProps = {
  movement: MovementSales;
  cellClass: string;
  borderClass: string;
  fmtQty: (n: number) => ReactNode;
  fmtRate: (n: number) => ReactNode;
  fmtValue: (n: number) => ReactNode;
  zeroValue?: ReactNode;
};

export function MovementSalesCells({
  movement,
  cellClass,
  borderClass,
  fmtQty,
  fmtRate,
  fmtValue,
  zeroValue = "$0.00",
}: SalesCellsProps) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  const sold = movement.soldQty ?? movement.outwardQty;
  const value = movement.soldValue ?? movement.outwardValue;
  const otherOut = +(movement.outwardQty - sold).toFixed(3);
  const price = sold > 0 ? value / sold : 0;
  const free = sold > 0 && value === 0;
  return (
    <>
      <td className={cellClass}>
        {fmtQty(sold)}
        {otherOut > 0 && (
          <div className="text-xs text-muted-foreground">
            {tNode("location-inventory.nonSale", { fmtQty: fmtQty(otherOut) })}
          </div>
        )}
      </td>
      <td className={cellClass}>{free ? "0.00" : fmtRate(price)}</td>
      <td className={cn(cellClass, borderClass)}>{free ? zeroValue : fmtValue(value)}</td>
    </>
  );
}

export function displayIssuedAmount(value: number, saleValue: number | undefined, format: (n: number) => ReactNode) {
  return saleValue === 0 ? "$0.00" : format(value);
}
