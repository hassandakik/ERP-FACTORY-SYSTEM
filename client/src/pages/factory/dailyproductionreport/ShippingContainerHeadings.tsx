// Extracted from ./FactoryShippingContainersTable.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { INV_LEFT, stickyHeadBase } from "../factoryshippingcontainers/utils";
import type { FactoryShippingContainersModel } from "./FactoryShippingContainersModel";

export function ShippingContainerHeadings({ m }: { m: FactoryShippingContainersModel }) {
  return (
    <TableHeader className="sticky top-0 z-20">
      <TableRow className="bg-slate-100/90 hover:bg-slate-100/90 dark:bg-muted dark:hover:bg-muted">
        {renderShippingIdentity(m)}
        {m.colVis.finalized && <TableHead className="text-xs min-w-[90px]">Finalized</TableHead>}
        {m.colVis.shippingCo && <TableHead className="text-xs min-w-[110px]">Shipping Co.</TableHead>}
        {m.colVis.documents && <TableHead className="text-xs min-w-[90px]">Documents</TableHead>}
        {m.colVis.containerCost && <TableHead className="text-xs min-w-[100px]">Container Cost</TableHead>}
        {m.colVis.ciNumber && <TableHead className="text-xs min-w-[100px]">CI No.</TableHead>}
        {m.colVis.note && <TableHead className="text-xs min-w-[110px]">Note</TableHead>}
        {m.colVis.anything && <TableHead className="text-xs min-w-[150px]">Anything</TableHead>}
        {m.colVis.whatsapp && <TableHead className="text-xs min-w-[90px]">WhatsApp</TableHead>}
        {m.colVis.done && <TableHead className="text-xs min-w-[80px]">Done</TableHead>}
      </TableRow>
    </TableHeader>
  );
}

function renderShippingIdentity(m: FactoryShippingContainersModel) {
  return (
    <>
      {m.colVis.orderDate && <TableHead className="text-xs w-20 min-w-[80px]">Order Date</TableHead>}
      {m.colVis.invoiceNumber && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: INV_LEFT, minWidth: "130px", width: "130px" }}
        >
          Invoice #
        </TableHead>
      )}
      {m.colVis.clientName && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: m.clientLeft, minWidth: "144px", width: "144px" }}
        >
          Client
        </TableHead>
      )}
      {m.colVis.status && <TableHead className="text-xs w-24 min-w-[96px]">Status</TableHead>}
      {m.colVis.containerNumber && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: m.containerLeft, minWidth: "120px", width: "120px" }}
        >
          Container #
        </TableHead>
      )}
      {m.colVis.destination && <TableHead className="text-xs min-w-[120px]">Destination</TableHead>}
      {m.colVis.eta && <TableHead className="text-xs min-w-[100px]">ETA</TableHead>}
      {m.colVis.arrived && <TableHead className="text-xs min-w-[90px]">Arrived</TableHead>}
    </>
  );
}
