import { useQuery } from "@tanstack/react-query";
import type { VoucherNoteItem } from "@shared/voucherNoteItems";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/formatNumber";
import { companyDataKey } from "@/lib/frontendDataArchitecture";

interface NoteResponse {
  voucherId: number;
  voucherType: string;
  items: VoucherNoteItem[];
}

export function LocalVoucherNoteItems({
  companyId,
  voucherId,
  voucherType,
}: {
  companyId: number;
  voucherId: number;
  voucherType: string;
}) {
  const query = useQuery<NoteResponse>({
    queryKey: companyDataKey(`/api/credit-notes/${voucherId}?view=items`, companyId),
    // An edit can replace every line while the dialog is closed.
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  if (query.isLoading)
    return (
      <p role="status" className="text-sm">
        Loading note items…
      </p>
    );
  const data = query.data;
  if (
    query.isError ||
    data?.voucherId !== voucherId ||
    data.voucherType !== voucherType ||
    !Array.isArray(data.items)
  ) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <span>Could not load the items for this note.</span>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return <VoucherNoteItems voucherType={voucherType} items={data.items} />;
}

export function VoucherNoteItems({ voucherType, items }: { voucherType: string; items: VoucherNoteItem[] }) {
  const incoming = voucherType === "Credit Note";
  const heading = incoming ? "Items returned" : "Items issued";
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="text-lg font-semibold">{heading}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No items were recorded for this note.</p>
      ) : (
        <Table mobileLayout="cards" aria-label={heading} scrollLabel={heading}>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead>Location</TableHead>
              <TableHead className="text-end">{incoming ? "Quantity returned" : "Quantity issued"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell data-no-translate className="[overflow-wrap:anywhere]">
                  <div className="font-medium text-sm">
                    {item.stockItemName || item.stockItemCode || `#${item.stockItemId}`}
                  </div>
                  {item.stockItemName && item.stockItemCode && (
                    <div className="text-xs text-muted-foreground">{item.stockItemCode}</div>
                  )}
                </TableCell>
                <TableCell data-no-translate>{item.locationName || "—"}</TableCell>
                <TableCell className="text-end text-sm font-semibold tabular-nums whitespace-nowrap" data-no-translate>
                  {formatQuantity(item.quantity)}
                  {item.uom && ` ${item.uom}`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
