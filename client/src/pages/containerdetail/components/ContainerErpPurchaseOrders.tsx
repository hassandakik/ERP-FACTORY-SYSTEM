import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./ContainerDetailErpView.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Trash2, Edit } from "lucide-react";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";

type ErpPurchaseOrder = ContainerErpView["alphabetizedPos"][number];

function PurchaseOrderActions({
  m,
  v,
  po,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  po: ErpPurchaseOrder;
}) {
  if ((m.isPropertiesContainer && !m.linkedTrade) || !m.canChangeExistingRecords) return null;
  if (m.linkedTrade && v.container.status !== "OTW") return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() =>
          m.setLocation(`${m.backUrl.startsWith("/properties") ? "/properties" : ""}/purchase-orders/${po.id}/edit`)
        }
        aria-label="Edit"
        data-testid={`button-edit-po-${po.id}`}
      >
        <Edit className="h-4 w-4" />
      </Button>
      {!m.linkedTrade && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => m.handleDeletePO(po.id, po.poNumber)}
          disabled={m.deletePOMutation.isPending}
          aria-label="Delete"
          data-testid={`button-delete-po-${po.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}

export function ContainerErpPurchaseOrders({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  return (
    <>
      {v.pos.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          No purchase orders found
        </div>
      ) : (
        <div className="space-y-4">
          {v.alphabetizedPos.map((po) => <PurchaseOrderCard key={po.id} m={m} v={v} po={po} />)}
        </div>
      )}
    </>
  );
}

function PurchaseOrderCard({ m, v, po }: { m: ContainerDetailErpViewModel; v: ContainerErpView; po: ErpPurchaseOrder }) {
  const menus = useStockReportColumnMenus(po.items, [
    { id: "item", label: "Item Name", kind: "text", value: (item) => item.itemName },
    { id: "qty", label: "Qty", kind: "number", value: (item) => item.quantity },
    { id: "rate", label: "Rate", kind: "number", value: (item) => item.rate },
    { id: "total", label: "Total", kind: "number", value: (item) => item.lineTotal },
  ], JSON.stringify([m.containerId, po.id, po.currency, m.isPropertiesContainer]), "container-po-" + po.id);
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
              {/* PO header bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-muted/40 border-b">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-sm" data-testid={`text-po-${po.poNumber}`}>
                    {po.poNumber}
                  </span>
                  <span className="text-xs text-muted-foreground">{po.currency}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular-nums">{m.formatAmount(po.itemsTotal)}</span>
                  <PurchaseOrderActions m={m} v={v} po={po} />
                </div>
              </div>

              <StockReportColumnControls menus={menus} />
              {menus.filteredRows.length === 0 && (
                <p className="px-4 py-3 text-sm text-muted-foreground">No PO lines match the column filters.</p>
              )}

              {/* Items table — desktop */}
              <div className="hidden md:block">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {menus.render("item", "desktop")}
                      </TableHead>
                      <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {menus.render("qty", "desktop")}
                      </TableHead>
                      <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {menus.render("rate", "desktop")}
                      </TableHead>
                      <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {menus.render("total", "desktop")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {menus.filteredRows.map((item) => (
                      <TableRow key={item.id} data-testid={`row-item-${item.id}`} className="text-sm">
                        <TableCell className="font-medium py-2">{item.itemName}</TableCell>
                        <TableCell className="text-end tabular-nums py-2 text-muted-foreground">
                          {v.fmtQty(item.quantity)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums py-2 text-muted-foreground">
                          {m.formatAmount(item.rate)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums py-2 font-semibold">
                          {m.formatAmount(item.lineTotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Items — mobile */}
              <div className="md:hidden divide-y">
                {menus.filteredRows.map((item) => (
                  <div key={item.id} className="px-4 py-3 text-sm" data-testid={`row-item-${item.id}`}>
                    <p className="font-medium mb-1.5">{item.itemName}</p>
                    <div className="grid grid-cols-2 gap-2 text-muted-foreground text-xs min-[400px]:grid-cols-3">
                      <div>
                        <span className="block">Qty</span>
                        <span className="font-mono font-medium text-foreground">{v.fmtQty(item.quantity)}</span>
                      </div>
                      <div>
                        <span className="block">Rate</span>
                        <span className="font-mono font-medium text-foreground">{m.formatAmount(item.rate)}</span>
                      </div>
                      <div>
                        <span className="block">Total</span>
                        <span className="font-mono font-semibold text-foreground">
                          {m.formatAmount(item.lineTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
    </div>
  );
}
