// The wipers and garbage products about to be re-entered, with their quantity, weight and worker.
import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatLabelNum } from "@/lib/labelHtml";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import type { useWipersReEntryState } from "./useWipersReEntryState";

type WipersCartTableProps = Pick<
  ReturnType<typeof useWipersReEntryState>,
  "assignWorker" | "cart" | "removeItem" | "setQtyDirect" | "updateQty" | "updateWeight" | "workers"
>;
type CartItem = WipersCartTableProps["cart"][number];

function useCartColumns({
  assignWorker,
  removeItem,
  setQtyDirect,
  updateQty,
  updateWeight,
  workers,
}: WipersCartTableProps): DataTableColumn<CartItem>[] {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return [
    { id: "product", header: t("factory-raw.product"), className: "font-medium", cell: (item) => item.product.name },
    {
      id: "articleCode",
      header: t("factory-raw.articleCode"),
      className: "text-muted-foreground text-sm",
      cell: (item) => item.product.articleCode || item.product.code,
    },
    {
      id: "qty",
      header: t("factory-raw.qty"),
      align: "end",
      headerClassName: "w-32",
      cell: (item) => <CartQuantity {...{ item, updateQty, setQtyDirect }} />,
    },
    {
      id: "weight",
      header: t("factory-raw.weightBaleKg"),
      align: "end",
      headerClassName: "w-32",
      cell: (item) => (
        <Input
          className="w-24 text-end font-mono ms-auto"
          defaultValue={item.weightPerBaleKg}
          onBlur={(e) => updateWeight(item.productId, e.target.value)}
          aria-label={t("factory-raw.weightBaleKg")}
          data-testid={`input-weight-${item.productId}`}
        />
      ),
    },
    {
      id: "totalWeight",
      header: t("factory-raw.totalWeight"),
      align: "end",
      className: "font-mono",
      cell: (item) => tNode("factory-raw.kg22", { value: formatLabelNum(item.qty * item.weightPerBaleKg) }),
    },
    {
      id: "worker",
      header: t("factory-raw.worker"),
      cell: (item) => <CartWorker {...{ item, workers, assignWorker }} />,
    },
    {
      id: "actions",
      header: "",
      label: t("factory-raw.actions"),
      phone: "actions",
      headerClassName: "w-10",
      cell: (item) => (
        <Button
          aria-label={t("factory-raw.remove")}
          size="icon"
          variant="ghost"
          onClick={() => removeItem(item.productId)}
          data-testid={`button-remove-${item.productId}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      ),
    },
  ];
}

export function WipersCartTable(props: WipersCartTableProps) {
  return (
    <DataTable
      columns={useCartColumns(props)}
      rows={props.cart}
      rowKey={(item) => item.productId}
      rowProps={(item) => ({ "data-testid": `row-cart-${item.productId}` })}
    />
  );
}

function CartQuantity({
  item,
  updateQty,
  setQtyDirect,
}: Pick<WipersCartTableProps, "updateQty" | "setQtyDirect"> & { item: CartItem }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        aria-label={t("factory-raw.decrease")}
        size="icon"
        variant="ghost"
        onClick={() => updateQty(item.productId, -1)}
        data-testid={`button-qty-minus-${item.productId}`}
      >
        <Minus className="h-3 w-3" />
      </Button>
      <Input
        className="w-14 text-center font-mono"
        value={item.qty}
        onChange={(e) => setQtyDirect(item.productId, e.target.value)}
        aria-label={t("factory-raw.qty")}
        data-testid={`input-qty-${item.productId}`}
      />
      <Button
        aria-label={t("factory-raw.add")}
        size="icon"
        variant="ghost"
        onClick={() => updateQty(item.productId, 1)}
        data-testid={`button-qty-plus-${item.productId}`}
      >
        <Plus className="h-3 w-3" />
      </Button>
    </div>
  );
}

function CartWorker({
  item,
  workers,
  assignWorker,
}: Pick<WipersCartTableProps, "workers" | "assignWorker"> & { item: CartItem }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Select
      value={item.finalizedBy?.toString() || "none"}
      onValueChange={(v) => assignWorker(item.productId, v === "none" ? null : parseInt(v))}
    >
      <SelectTrigger
        className="h-8 w-28"
        aria-label={t("factory-raw.worker")}
        data-testid={`select-worker-${item.productId}`}
      >
        <SelectValue placeholder={t("factory-raw.none")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{t("factory-raw.none")}</SelectItem>
        {workers.map((w) => (
          <SelectItem key={w.id} value={w.id.toString()}>
            {w.fullName || w.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
