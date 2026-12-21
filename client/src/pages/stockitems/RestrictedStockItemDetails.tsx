import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { StockItemDetailsDialogProps } from "@/components/stockitemdetailsdialog/types";
import { canSeeStockCost } from "@shared/customFinancialFields";

type Item = {
  code: string;
  name: string;
  uom: string;
  openingQty?: string;
  openingRate?: string;
  openingValue?: string;
  sellingPrice?: string;
};

export function RestrictedStockItemDetails({
  open,
  onOpenChange,
  stockItemId,
  stockItemName,
  fields,
  companyId,
}: StockItemDetailsDialogProps & { fields: string[]; companyId?: number }) {
  const { data, isLoading, isError } = useQuery<Item>({
    queryKey: [API.stockItems.list.path + "/" + stockItemId, companyId, "restricted-details", fields],
    queryFn: async () => {
      const response = await apiRequest("GET", API.stockItems.list.path + "/" + stockItemId);
      return response.json();
    },
    enabled: open && !!stockItemId && companyId !== undefined,
  });
  const values = data
    ? [
        ["Code", data.code],
        ["Name", data.name],
        ["UOM", data.uom],
        ["Opening quantity", data.openingQty],
        ...(canSeeStockCost(fields)
          ? [
              ["Opening rate", data.openingRate],
              ["Opening value", data.openingValue],
            ]
          : []),
        ...(fields.includes("fld_sell_price") ? [["Selling price", data.sellingPrice]] : []),
      ]
    : [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{stockItemName}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Only permitted stock master fields are displayed. Financial history and unreviewed actions are restricted.
        </p>
        {isLoading && <p>Loading…</p>}
        {isError && <p role="alert">Could not load stock item.</p>}
        <dl className="space-y-2">
          {values.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt>{label}</dt>
              <dd>{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
