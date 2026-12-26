// Extracted from ./FactoryStockItemDetail.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { factoryLocationColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Package } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage, factoryStockText } from "@/i18n/catalog/factory-stock";

export interface PressedEntry {
  date: string;
  qty: number;
  totalWeight: number;
  totalCost: number;
}

export interface SaleEntry {
  orderId: number;
  invoiceNumber: string;
  orderDate: string;
  containerNumber: string | null;
  customerName: string;
  qty: number;
  pricePerBale: string;
  total: string;
  status: string;
}

export interface LoadedEntry {
  orderId: number;
  invoiceNumber: string;
  orderDate: string;
  containerNumber: string | null;
  customerName: string;
  qty: number;
  total: string;
  status: string;
}

interface StockLocation {
  locationId: number;
  locationName: string;
  qty: number;
  totalWeight: number;
}

interface CurrentStock {
  totalQty: number;
  totalWeight: number;
  locations: StockLocation[];
}

export interface BaleProductDetail {
  product: { id: number; name: string; articleCode: string | null };
  pressed: PressedEntry[];
  sales: SaleEntry[];
  loaded: LoadedEntry[];
  currentStock: CurrentStock;
}

export const fmt = (n: number) => {
  const s = n % 1 === 0 ? n.toString() : n.toFixed(2).replace(/\.?0+$/, "");
  return s;
};

const LOCATION_COLUMN: DataTableColumn<StockLocation> = {
  id: "location",
  header: <FactoryStockMessage k="factory-stock.location" />,
  className: "text-sm",
  cell: (loc) => loc.locationName,
  footer: <FactoryStockMessage k="factory-stock.total2" />,
};

export function FactoryStockItemCurrentStockCard({ data }: { data: BaleProductDetail }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const locations = useFactoryDetailRules(
    data.currentStock?.locations ?? [],
    factoryLocationColumns,
    data.product.id,
    "locations"
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Package className="h-4 w-4" />
          {t("factory-stock.currentStock")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!data.currentStock || data.currentStock.totalQty === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">{t("factory-stock.noBalesCurrentlyIn")}</div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">{t("factory-stock.totalBales")}</p>
                <p className="text-2xl font-bold font-mono" data-testid="text-current-stock-qty">
                  {data.currentStock.totalQty}
                </p>
              </div>
              <div className="rounded-md border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">{t("factory-stock.totalWeight2")}</p>
                <p className="text-2xl font-bold font-mono" data-testid="text-current-stock-weight">
                  {fmt(data.currentStock.totalWeight)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">{t("factory-stock.kg12")}</span>
                </p>
              </div>
            </div>
            {data.currentStock.locations.length > 0 && (
              <div className="table-responsive">
                {locations.controls}
                <DataTable
                  stickyFooter
                  footerWhenEmpty
                  columns={[
                    LOCATION_COLUMN,
                    {
                      id: "bales",
                      header: t("factory-stock.bales2"),
                      numeric: true,
                      className: "font-mono text-sm",
                      cell: (loc) => loc.qty,
                      footer: data.currentStock.totalQty,
                      footerClassName: "font-mono",
                    },
                    {
                      id: "weightKg",
                      header: t("factory-stock.weightKg"),
                      numeric: true,
                      className: "font-mono text-sm",
                      cell: (loc) => fmt(loc.totalWeight),
                      footer: fmt(data.currentStock.totalWeight),
                      footerClassName: "font-mono",
                    },
                  ]}
                  rows={locations.filteredRows}
                  rowKey={(loc) => loc.locationId}
                  emptyMessage={locations.noMatches ? t("factory-stock.noRowsMatchThe") : undefined}
                  rowProps={(loc) => ({ "data-testid": `row-stock-location-${loc.locationId}` })}
                />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
