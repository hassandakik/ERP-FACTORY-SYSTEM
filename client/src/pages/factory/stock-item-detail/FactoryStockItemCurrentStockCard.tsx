// Extracted from ./FactoryStockItemDetail.tsx
import { factoryLocationColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Package } from "lucide-react";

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

export function FactoryStockItemCurrentStockCard({ data }: { data: BaleProductDetail }) {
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
          Current Stock
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!data.currentStock || data.currentStock.totalQty === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">No bales currently in stock</div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Total Bales</p>
                <p className="text-2xl font-bold font-mono" data-testid="text-current-stock-qty">
                  {data.currentStock.totalQty}
                </p>
              </div>
              <div className="rounded-md border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Total Weight</p>
                <p className="text-2xl font-bold font-mono" data-testid="text-current-stock-weight">
                  {fmt(data.currentStock.totalWeight)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">kg</span>
                </p>
              </div>
            </div>
            {data.currentStock.locations.length > 0 && (
              <div className="table-responsive">
                {locations.controls}
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 z-30 bg-background">
                    <TableRow>
                      <TableHead>Location</TableHead>
                      <TableHead className="text-end">Bales</TableHead>
                      <TableHead className="text-end">Weight (kg)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locations.noMatches && (
                      <TableRow>
                        <TableCell colSpan={3} className="py-6 text-center text-sm text-muted-foreground">
                          No rows match the column filters
                        </TableCell>
                      </TableRow>
                    )}
                    {locations.filteredRows.map((loc) => (
                      <TableRow key={loc.locationId} data-testid={`row-stock-location-${loc.locationId}`}>
                        <TableCell className="text-sm">{loc.locationName}</TableCell>
                        <TableCell className="text-end font-mono text-sm">{loc.qty}</TableCell>
                        <TableCell className="text-end font-mono text-sm">{fmt(loc.totalWeight)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter className="sticky bottom-0 z-20 bg-background">
                    <TableRow className="font-semibold text-sm">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-end font-mono">{data.currentStock.totalQty}</TableCell>
                      <TableCell className="text-end font-mono">{fmt(data.currentStock.totalWeight)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
