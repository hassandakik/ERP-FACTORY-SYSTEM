// Extracted from ./BaleProductsView1.tsx
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { BaleProductsView1TableHeaderSection } from "./useBaleProductsView1State";
import type { useBaleProductsView1State } from "./useBaleProductsView1State";
import type { GroupedProduct } from "@/pages/baleproducts/types";

export function BaleProductsGroupedTable({
  hideAvgRate,
  hideSellingPriceBP,
  mhd,
  groupedProducts,
  toggleGroup,
  selectedIds,
  toggleSelectAll,
  expandedGroups,
  categoryMap,
  toggleSelectId,
  canEditProducts,
  setEditingProduct,
}: {
  hideAvgRate: boolean;
  hideSellingPriceBP: boolean;
  mhd: ReturnType<typeof useBaleProductsView1State>["mhd"];
  groupedProducts: (GroupedProduct & { _key: string })[];
  toggleGroup: (key: string) => void;
  selectedIds: Set<number>;
  toggleSelectAll: ReturnType<typeof useBaleProductsView1State>["toggleSelectAll"];
  expandedGroups: Set<string>;
  categoryMap: Map<number, string>;
  toggleSelectId: (id: number) => void;
  canEditProducts: boolean;
  setEditingProduct: ReturnType<typeof useBaleProductsView1State>["setEditingProduct"];
}) {
  return (
    <Table
      mobileLayout="cards"
      wrapperClassName="rounded-none border-x-0 border-b-0 border-t-0 shadow-inner shadow-slate-200/20 dark:shadow-blue-400/5"
      className="[&_tbody_tr:hover]:bg-blue-50/70 dark:[&_tbody_tr:hover]:bg-blue-500/10 [&_td]:border-slate-200/70 dark:[&_td]:border-blue-200/10 [&_th]:border-slate-200/80 dark:[&_th]:border-blue-200/10"
    >
      <BaleProductsView1TableHeaderSection hideAvgRate={hideAvgRate} hideSellingPriceBP={hideSellingPriceBP} />
      <TableBody>
        {mhd
          .sortRows(groupedProducts, (group) => group.articleCode)
          .map((group) => (
            <>
              <TableRow
                key={group._key}
                className="cursor-pointer hover-elevate"
                onClick={() => toggleGroup(group._key)}
                data-testid={`row-group-${group._key}`}
              >
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={group.items.length > 0 && group.items.every((p) => selectedIds.has(p.id))}
                    onCheckedChange={() => toggleSelectAll(group.items)}
                  />
                </TableCell>
                <TableCell>
                  {expandedGroups.has(group._key) ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                  )}
                </TableCell>
                <TableCell className="font-mono font-medium">{group.articleCode || "-"}</TableCell>
                <TableCell className="font-medium">{mhd.nameFor(group.articleCode, group.name)}</TableCell>
                <TableCell className="text-muted-foreground">
                  {group.items[0]?.categoryId ? categoryMap.get(group.items[0].categoryId) || "-" : "-"}
                </TableCell>
                <TableCell className="text-muted-foreground">{Array.from(new Set(group.items.map((item) => item.source || "—"))).join(", ")}</TableCell>
                <TableCell></TableCell>
                {!hideAvgRate && <TableCell></TableCell>}
                {!hideSellingPriceBP && <TableCell></TableCell>}
                <TableCell className="text-end">
                  <Badge variant="secondary">{group.count}</Badge>
                </TableCell>
                <TableCell></TableCell>
              </TableRow>
              {expandedGroups.has(group._key) &&
                mhd
                  .sortRows(group.items, (product) => product.articleCode)
                  .map((product) => (
                    <TableRow
                      key={product.id}
                      className={`bg-muted/30 ${selectedIds.has(product.id) ? "bg-muted/60" : ""}`}
                      data-testid={`row-product-${product.id}`}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedIds.has(product.id)}
                          onCheckedChange={() => toggleSelectId(product.id)}
                          data-testid={`checkbox-product-${product.id}`}
                        />
                      </TableCell>
                      <TableCell></TableCell>
                      <TableCell className="font-mono text-muted-foreground text-sm ps-8">
                        {product.articleCode || "-"}
                      </TableCell>
                      <TableCell className="text-sm">{mhd.nameFor(product.articleCode, product.name)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {product.categoryId ? categoryMap.get(product.categoryId) || "-" : "-"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{product.source || "—"}</TableCell>
                      <TableCell className="text-end text-sm text-muted-foreground">
                        {product.weightPerBaleKg ? `${product.weightPerBaleKg} kg` : "-"}
                      </TableCell>
                      {!hideAvgRate && (
                        <TableCell className="text-end text-sm font-mono text-muted-foreground">
                          {product.productionPrice && parseFloat(product.productionPrice) > 0
                            ? parseFloat(product.productionPrice).toLocaleString()
                            : "—"}
                        </TableCell>
                      )}
                      {!hideSellingPriceBP && (
                        <TableCell className="text-end text-sm font-mono text-muted-foreground">
                          {product.sellingPrice && parseFloat(product.sellingPrice) > 0
                            ? parseFloat(product.sellingPrice).toLocaleString()
                            : "—"}
                        </TableCell>
                      )}
                      <TableCell></TableCell>
                      <TableCell>
                        {canEditProducts && (
                          <Button
                            aria-label="Edit"
                            size="icon"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingProduct(product);
                            }}
                            data-testid={`button-edit-product-${product.id}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
            </>
          ))}
      </TableBody>
    </Table>
  );
}
