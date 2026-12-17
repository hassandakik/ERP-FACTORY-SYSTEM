// Extracted from ./SupplierProformaDetailCard.tsx
import { useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import { calculateLineTotal } from "./useSupplierProformasData";
import type { Proforma } from "@/pages/supplier-proformas/supplierProformaLineModel";
import type { ProformaLine } from "@/pages/supplier-proformas/supplierProformaLineModel";

const proformaLineColumns = [
  { id: "barcode", label: "Barcode", kind: "text", value: (line: ProformaLine) => line.barcode },
  { id: "item", label: "Item Name", kind: "text", value: (line: ProformaLine) => line.itemName },
  { id: "qty", label: "Qty", kind: "number", value: (line: ProformaLine) => line.qty },
  { id: "price", label: "Price/Bale", kind: "number", value: (line: ProformaLine) => line.pricePerBale },
  {
    id: "total",
    label: "Total Amount",
    kind: "number",
    value: (line: ProformaLine) => calculateLineTotal(line.qty, line.pricePerBale),
  },
] as const;
type ProformaLineColumnId = (typeof proformaLineColumns)[number]["id"];

// Filters are display-only and are switched off while a line is added or edited, so a draft is never hidden.
export function useProformaLineFilters(
  lines: ProformaLine[],
  proforma: Proforma | undefined,
  addingLine: boolean,
  editingLineId: number | null
) {
  const editing = addingLine || editingLineId !== null;
  const menus = useStockReportColumnMenus(
    lines,
    [...proformaLineColumns],
    JSON.stringify([proforma?.id, proforma?.companyId, editing]),
    "supplier-proforma-lines"
  );
  const head = (id: ProformaLineColumnId) =>
    editing ? proformaLineColumns.find((column) => column.id === id)?.label : menus.render(id, "desktop");
  return { editing, menus, shownLines: editing ? lines : menus.filteredRows, head };
}
