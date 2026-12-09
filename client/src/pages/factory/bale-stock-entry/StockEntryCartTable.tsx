// Extracted from ./StockEntryCart.tsx
import { Trash2, Plus, Minus, PackageOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { BaleLogoPickerPopover } from "./BaleLogoPickerPopover";
import { ActionsTableHead } from "../ActionsTableHead";
import {
  qtyInputProps,
  qtyMinusProps,
  qtyPlusProps,
  removeItemProps,
  weightInputProps,
  workerTriggerProps,
} from "./stockEntryA11y";
import type { FactoryBaleProduct } from "@shared/schema";

type StockEntryProduct = FactoryBaleProduct & {
  grade?: string | null;
  categoryName?: string | null;
};

export interface CartItem {
  productId: number;
  product: StockEntryProduct;
  qty: number;
  weightPerBaleKg: number;
  finalizedBy: number | null;
  overrideLogoId: number | null;
}

export interface WorkerOption {
  id: number;
  fullName?: string | null;
  name?: string | null;
  active?: boolean | null;
}

export interface CustomerOption {
  id: number;
  legalName?: string | null;
  active?: boolean | null;
}

export function StockEntryCartTable({
  cart,
  onUpdateQty,
  onSetQty,
  handleCellKeyDown,
  onUpdateWeight,
  onAssignWorker,
  filteredWorkers,
  allCustomers,
  onSetLogoOverride,
  logoPickerOpen,
  onLogoPickerOpenChange,
  onRemoveItem,
}: {
  cart: CartItem[];
  onUpdateQty: (productId: number, delta: number) => void;
  onSetQty: (productId: number, qty: number) => void;
  handleCellKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, productId: number, col: "qty" | "weight") => void;
  onUpdateWeight: (productId: number, weight: number) => void;
  onAssignWorker: (productId: number, workerId: number | null) => void;
  filteredWorkers: WorkerOption[];
  allCustomers: CustomerOption[];
  onSetLogoOverride: (productId: number, logoId: number | null) => void;
  logoPickerOpen: number | null;
  onLogoPickerOpenChange: (productId: number | null) => void;
  onRemoveItem: (productId: number) => void;
}) {
  return (
    <div className="stock-entry-desktop-table hidden overflow-hidden rounded-2xl border bg-card/50 md:block phone-land:hidden">
      <Table mobileLayout="cards" scrollLabel="Bales ready for stock entry" minimumWidth="56rem" stickyFirstColumn>
        <TableHeader>
          <TableRow className="stock-entry-table-header bg-muted/30">
            <TableHead className="w-[40%]">Product</TableHead>
            <TableHead className="w-[15%] text-center">Bale Qty</TableHead>
            <TableHead className="w-[15%] text-right">Kg / Bale</TableHead>
            <TableHead className="w-[20%]">Finalized By</TableHead>
            <ActionsTableHead className="w-[10%] text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {cart.map((item) => (
            <TableRow
              key={item.productId}
              className="transition-colors hover:bg-muted/30"
              data-testid={`row-cart-${item.productId}`}
            >
              <TableCell>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <span className="text-[11px] font-bold text-primary">{item.product?.grade || "STK"}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold" data-testid={`text-cart-name-${item.productId}`}>
                      {item.product?.name}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <code className="rounded-sm bg-muted px-1 font-mono text-[11px] text-muted-foreground">
                        {item.product?.articleCode || item.product?.code}
                      </code>
                      {item.product?.categoryName && (
                        <Badge variant="outline" className="h-3.5 px-1 py-0 text-[11px] font-medium">
                          {item.product.categoryName}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-md"
                    onClick={() => onUpdateQty(item.productId, -1)}
                    {...qtyMinusProps(item)}
                  >
                    <Minus className="h-3 w-3" />
                  </Button>
                  <Input
                    type="number"
                    value={item.qty}
                    onChange={(e) => onSetQty(item.productId, parseInt(e.target.value) || 0)}
                    onKeyDown={(e) => handleCellKeyDown(e, item.productId, "qty")}
                    className="h-7 w-12 p-0 text-center font-bold"
                    {...qtyInputProps(item)}
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-md"
                    onClick={() => onUpdateQty(item.productId, 1)}
                    {...qtyPlusProps(item)}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1.5">
                  <Input
                    type="number"
                    value={item.weightPerBaleKg}
                    onChange={(e) => onUpdateWeight(item.productId, parseFloat(e.target.value) || 0)}
                    onKeyDown={(e) => handleCellKeyDown(e, item.productId, "weight")}
                    className="h-7 w-16 text-right font-medium"
                    step="0.1"
                    {...weightInputProps(item)}
                  />
                  <span className="text-[11px] font-medium uppercase text-muted-foreground">kg</span>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-1">
                  <Select
                    value={item.finalizedBy ? String(item.finalizedBy) : "none"}
                    onValueChange={(val) => onAssignWorker(item.productId, val === "none" ? null : parseInt(val))}
                  >
                    <SelectTrigger className="h-7 py-0 text-xs" {...workerTriggerProps(item)}>
                      <SelectValue placeholder="Select worker..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unassigned</SelectItem>
                      {filteredWorkers.map((w) => (
                        <SelectItem key={w.id} value={String(w.id)}>
                          {w.fullName || w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <BaleLogoPickerPopover
                    productId={item.productId}
                    overrideLogoId={item.overrideLogoId}
                    allCustomers={allCustomers}
                    onSelect={(logoId) => onSetLogoOverride(item.productId, logoId)}
                    open={logoPickerOpen === item.productId}
                    onOpenChange={(open) => onLogoPickerOpenChange(open ? item.productId : null)}
                  />
                </div>
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground transition-colors hover:text-destructive"
                  onClick={() => onRemoveItem(item.productId)}
                  {...removeItemProps(item)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {cart.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="stock-entry-empty-state h-56 text-center text-muted-foreground">
                <div className="flex flex-col items-center justify-center gap-2 py-5">
                  <span className="stock-entry-empty-icon flex h-16 w-16 items-center justify-center rounded-2xl">
                    <PackageOpen className="h-9 w-9" aria-hidden="true" />
                  </span>
                  <strong className="mt-1 text-base font-bold text-foreground">No items added yet</strong>
                  <span className="text-xs sm:text-sm">
                    Scan a code or type a product name to add production items.
                  </span>
                </div>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
