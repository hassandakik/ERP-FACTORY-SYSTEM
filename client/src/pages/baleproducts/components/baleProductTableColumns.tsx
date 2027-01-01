// Columns shared by the active and hidden bale product tables.
import type { ReactNode } from "react";
import type { FactoryBaleProduct } from "@shared/schema";
import { Checkbox } from "@/components/ui/checkbox";
import type { DataTableColumn } from "@/components/ui/data-table";
import { baleproductsText } from "@/i18n/catalog/baleproducts";

/** A column heading with its sort and filter menu. */
export function productHeading(id: string, header: string, menu: ReactNode) {
  return {
    id,
    header,
    headerMenu: <span className="inline-flex items-center gap-1">{menu}</span>,
    headerClassName: "text-xs font-semibold text-muted-foreground uppercase tracking-wide",
  };
}

/** The checkbox of each product, with "select all" in the heading. */
export function productSelectColumn({
  products,
  selectedIds,
  toggleSelectAll,
  toggleSelectId,
  allTestId,
  rowTestId,
}: {
  products: FactoryBaleProduct[];
  selectedIds: Set<number>;
  toggleSelectAll: (products: FactoryBaleProduct[]) => void;
  toggleSelectId: (id: number) => void;
  allTestId: string;
  rowTestId: string;
}): DataTableColumn<FactoryBaleProduct> {
  return {
    id: "select",
    header: (
      <Checkbox
        checked={products.length > 0 && products.every((product) => selectedIds.has(product.id))}
        onCheckedChange={() => toggleSelectAll(products)}
        aria-label={baleproductsText("baleproducts.selectAll")}
        data-testid={allTestId}
      />
    ),
    label: baleproductsText("baleproducts.selectAll"),
    width: "2rem",
    phone: "actions",
    cell: (product) => (
      <Checkbox
        checked={selectedIds.has(product.id)}
        onCheckedChange={() => toggleSelectId(product.id)}
        aria-label={product.name}
        data-testid={`${rowTestId}-${product.id}`}
      />
    ),
  };
}
