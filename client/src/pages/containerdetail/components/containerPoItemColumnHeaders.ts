import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { ContainerErpView } from "./ContainerDetailErpViewModel";
import { containersText } from "@/i18n/catalog/containers";

type ErpPurchaseOrder = ContainerErpView["alphabetizedPos"][number];
export type ContainerPoItemRow = { po: ErpPurchaseOrder; item: ErpPurchaseOrder["items"][number] };

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: string | number | null | undefined) => {
  const parsed = Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(parsed) ? null : String(parsed);
};

/*
 * /containers/:id and /properties/containers/:id read /api/containers/:id, which
 * returns every purchase order and line of the container after the company and
 * linked-trade checks. One set of filters covers every PO's lines. Rate and Total are
 * cost columns and are not facets; PO header totals and container totals keep
 * the posted values.
 */
export const containerPoItemColumns = defineLoadedTableColumns(
  ["item", "po", "qty"] as const,
  {
    get item() {
      return containersText("containers.itemName");
    },
    get po() {
      return containersText("containers.purchaseOrder2");
    },
    get qty() {
      return containersText("containers.qty");
    },
  },
  { item: "text", po: "text", qty: "number" },
  {
    item: (row: ContainerPoItemRow) => text(row.item.itemName),
    po: (row: ContainerPoItemRow) => text(row.po.poNumber),
    qty: (row: ContainerPoItemRow) => num(row.item.quantity),
  }
);
