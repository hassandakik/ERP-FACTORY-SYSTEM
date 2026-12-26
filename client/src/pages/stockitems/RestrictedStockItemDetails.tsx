import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { StockItemDetailsDialogProps } from "@/components/stockitemdetailsdialog/types";
import { canSeeStockCost } from "@shared/customFinancialFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const { t } = useModuleTranslation(stockItemsCatalog);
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
        <p className="text-sm text-muted-foreground">{t("stock-items.onlyPermittedStockMaster")}</p>
        {isLoading && <p>{t("stock-items.loading")}</p>}
        {isError && <p role="alert">{t("stock-items.couldNotLoadStock")}</p>}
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
