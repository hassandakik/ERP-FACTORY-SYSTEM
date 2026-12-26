import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import type { VoucherWithItems } from "./posdaybook/types";
import { posDaybookTransferText } from "@shared/posDaybookTransferText";

/** No pricing, internal valuation, account entries or edit actions in POS transfer details. */
export function POSDaybookTransferDetails({ transfer }: { transfer: VoucherWithItems["transferData"] }) {
  if (!transfer) {
    return <div className="py-6 text-center text-muted-foreground">{posDaybookTransferText.unavailable}</div>;
  }

  return (
    <div className="space-y-4" data-testid="pos-daybook-transfer-details">
      <div className="grid gap-3 rounded-lg border p-3 text-sm sm:grid-cols-2">
        <div>
          <span className="text-muted-foreground">{posDaybookTransferText.from}</span>{" "}
          <span data-testid="pos-transfer-source">
            {transfer.sourceLocationName || posDaybookTransferText.multiSource}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">{posDaybookTransferText.to}</span>{" "}
          <span data-testid="pos-transfer-destination">{transfer.destinationLocationName}</span>
        </div>
        <div>
          <span className="text-muted-foreground">{posDaybookTransferText.status}</span>{" "}
          <Badge variant="secondary">
            {transfer.inventoryApplied ? posDaybookTransferText.stockApplied : posDaybookTransferText.stockPending}
          </Badge>
        </div>
        {transfer.notes && (
          <div className="sm:col-span-2">
            <span className="text-muted-foreground">{posDaybookTransferText.notes}</span> {transfer.notes}
          </div>
        )}
      </div>
      <DataTable
        columns={[
          {
            id: "posdaybooktransfertextItem",
            header: posDaybookTransferText.item,
            cell: (item) => (
              <>
                <div className="font-medium">{item.stockItemName || item.stockItemCode}</div>
                <div className="text-xs text-muted-foreground">{item.stockItemCode}</div>
              </>
            ),
          },
          {
            id: "posdaybooktransfertextSource",
            header: posDaybookTransferText.source,
            headerClassName: "hidden sm:table-cell",
            className: "hidden sm:table-cell",
            cell: (item) => item.sourceLocationName || transfer.sourceLocationName,
          },
          {
            id: "posdaybooktransfertextQuantity",
            header: posDaybookTransferText.quantity,
            numeric: true,
            cell: (item) => (
              <>
                {item.quantity} {item.stockItemUom || ""}
              </>
            ),
          },
        ]}
        rows={transfer.items}
        rowKey={(item) => item.id}
        emptyMessage={posDaybookTransferText.noItems}
        mobileLayout="scroll"
      />
    </div>
  );
}
