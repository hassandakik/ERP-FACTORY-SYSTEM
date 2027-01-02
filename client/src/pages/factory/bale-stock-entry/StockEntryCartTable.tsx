// Extracted from ./StockEntryCart.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Trash2, Plus, Minus, PackageOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { NumericInput } from "@/components/ui/numeric-input";
import { StockEntryWorkerPicker, StockEntryPendingPicker, type WorkerSelection } from "./StockEntryWorkerPicker";
import { Badge } from "@/components/ui/badge";
import { BaleLogoPickerPopover } from "./BaleLogoPickerPopover";

import { qtyInputProps, qtyMinusProps, qtyPlusProps, removeItemProps, weightInputProps } from "./stockEntryA11y";
import type { FactoryBaleProduct } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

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
  pending?: boolean;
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

const PRODUCT_COLUMN: DataTableColumn<CartItem> = {
  id: "product",
  header: <FactoryProductionMessage k="factory-production.product" />,
  headerClassName: "w-[34%]",
  cell: (item) => (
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
  ),
};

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
  onAssignWorker: (productId: number, workerId: WorkerSelection) => void;
  filteredWorkers: WorkerOption[];
  allCustomers: CustomerOption[];
  onSetLogoOverride: (productId: number, logoId: number | null) => void;
  logoPickerOpen: number | null;
  onLogoPickerOpenChange: (productId: number | null) => void;
  onRemoveItem: (productId: number) => void;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="stock-entry-desktop-table hidden overflow-hidden rounded-2xl border bg-card/50 md:block phone-land:hidden">
      <DataTable
        columns={[
          PRODUCT_COLUMN,
          {
            id: "baleQty",
            header: t("factory-production.baleQty"),
            headerClassName: "text-center w-[13%]",
            cell: (item) => (
              <div className="flex items-center justify-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => onUpdateQty(item.productId, -1)}
                  {...qtyMinusProps(item)}
                >
                  <Minus className="h-3 w-3" />
                </Button>
                <NumericInput
                  value={item.qty}
                  onChange={(e) => onSetQty(item.productId, parseInt(e.target.value) || 0)}
                  onKeyDown={(e) => handleCellKeyDown(e, item.productId, "qty")}
                  className="h-7 w-12 p-0 text-center font-bold"
                  {...qtyInputProps(item)}
                />
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => onUpdateQty(item.productId, 1)}
                  {...qtyPlusProps(item)}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
            ),
          },
          {
            id: "kgBale",
            header: t("factory-production.kgBale"),
            headerClassName: "text-end w-[13%]",
            cell: (item) => (
              <div className="flex items-center justify-end gap-1.5">
                <NumericInput
                  value={item.weightPerBaleKg}
                  onChange={(e) => onUpdateWeight(item.productId, parseFloat(e.target.value) || 0)}
                  onKeyDown={(e) => handleCellKeyDown(e, item.productId, "weight")}
                  className="h-7 w-16 text-end font-medium"
                  step="0.1"
                  {...weightInputProps(item)}
                />
                <span className="text-[11px] font-medium uppercase text-muted-foreground">
                  {t("factory-production.kg5")}
                </span>
              </div>
            ),
          },
          workerColumn({
            filteredWorkers,
            onAssignWorker,
            allCustomers,
            onSetLogoOverride,
            logoPickerOpen,
            onLogoPickerOpenChange,
          }),
          pendingStatusColumn(onAssignWorker),
          {
            id: "actions",
            header: "",
            label: t("factory-production.actions"),
            align: "end",
            headerClassName: "w-[6%]",
            phone: "actions",
            cell: (item) => (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                onClick={() => onRemoveItem(item.productId)}
                {...removeItemProps(item)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ),
          },
        ]}
        rows={cart}
        rowKey={(item) => item.productId}
        emptyMessage={
          <div className="flex flex-col items-center justify-center gap-2 py-5">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-soft text-brand-soft-foreground">
              <PackageOpen className="h-9 w-9" aria-hidden="true" />
            </span>
            <strong className="mt-1 text-base font-bold text-foreground">
              {t("factory-production.noItemsAddedYet2")}
            </strong>
            <span className="text-xs sm:text-sm">{t("factory-production.scanACodeOr")}</span>
          </div>
        }
        rowProps={(item) => ({
          className: "transition-colors hover:bg-muted/30",
          "data-testid": `row-cart-${item.productId}`,
        })}
        scrollLabel={t("factory-production.balesReadyForStock")}
        minimumWidth="56rem"
        stickyFirstColumn={true}
      />
    </div>
  );
}

function pendingStatusColumn(onSelect: (id: number, selection: WorkerSelection) => void): DataTableColumn<CartItem> {
  return {
    id: "pendingStatus",
    header: <FactoryProductionMessage k="factory-production.status" />,
    headerClassName: "w-[14%]",
    cell: (item) => <StockEntryPendingPicker item={item} onSelect={onSelect} />,
  };
}

function workerColumn({
  filteredWorkers,
  onAssignWorker,
  allCustomers,
  onSetLogoOverride,
  logoPickerOpen,
  onLogoPickerOpenChange,
}: Pick<
  React.ComponentProps<typeof StockEntryCartTable>,
  | "filteredWorkers"
  | "onAssignWorker"
  | "allCustomers"
  | "onSetLogoOverride"
  | "logoPickerOpen"
  | "onLogoPickerOpenChange"
>): DataTableColumn<CartItem> {
  return {
    id: "finalizedBy",
    header: <FactoryProductionMessage k="factory-production.finalizedBy2" />,
    headerClassName: "w-[20%]",
    cell: (item) => (
      <div className="flex items-center gap-1">
        <StockEntryWorkerPicker item={item} workers={filteredWorkers} onSelect={onAssignWorker} />
        <BaleLogoPickerPopover
          productId={item.productId}
          overrideLogoId={item.overrideLogoId}
          allCustomers={allCustomers}
          onSelect={(logoId) => onSetLogoOverride(item.productId, logoId)}
          open={logoPickerOpen === item.productId}
          onOpenChange={(open) => onLogoPickerOpenChange(open ? item.productId : null)}
        />
      </div>
    ),
  };
}
