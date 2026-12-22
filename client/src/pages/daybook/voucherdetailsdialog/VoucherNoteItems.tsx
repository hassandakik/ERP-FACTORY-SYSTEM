import { useQuery } from "@tanstack/react-query";
import type { VoucherNoteItem } from "@shared/voucherNoteItems";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { voucherNoteLabels as labels } from "@/i18n/voucherKpiTranslations";
import { formatQuantity } from "@/lib/formatNumber";
import { API } from "@/lib/api/endpoints";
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
  const language = useApplicationLanguageCode();
  const query = useQuery<NoteResponse>({
    queryKey: companyDataKey(`${API.creditNotes.root.path}/${voucherId}?view=items`, companyId),
    // An edit can replace every line while the dialog is closed.
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  if (query.isLoading)
    return (
      <p role="status" className="text-sm">
        {labels.loading[language]}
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
        <span>{labels.error[language]}</span>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          {labels.retry[language]}
        </Button>
      </div>
    );
  }
  return <VoucherNoteItems voucherType={voucherType} items={data.items} />;
}

export function VoucherNoteItems({ voucherType, items }: { voucherType: string; items: VoucherNoteItem[] }) {
  const language = useApplicationLanguageCode();
  const incoming = voucherType === "Credit Note";
  const heading = (incoming ? labels.returned : labels.issued)[language];
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="text-lg font-semibold">{heading}</h3>
      <DataTable
        rows={items}
        rowKey={(item) => item.id}
        aria-label={heading}
        scrollLabel={heading}
        emptyMessage={labels.empty[language]}
        columns={[
          {
            id: "item",
            header: labels.item[language],
            phone: "title",
            cell: (item) => (
              <span data-no-translate className="[overflow-wrap:anywhere]">
                <span className="block text-sm font-medium">
                  {item.stockItemName || item.stockItemCode || `#${item.stockItemId}`}
                </span>
                {item.stockItemName && item.stockItemCode && (
                  <span className="block text-xs text-muted-foreground">{item.stockItemCode}</span>
                )}
              </span>
            ),
          },
          {
            id: "location",
            header: labels.location[language],
            cell: (item) => <span data-no-translate>{item.locationName || "—"}</span>,
          },
          {
            id: "quantity",
            header: (incoming ? labels.quantityReturned : labels.quantityIssued)[language],
            numeric: true,
            cell: (item) => (
              <span className="text-sm font-semibold tabular-nums" data-no-translate>
                {formatQuantity(item.quantity)}
                {item.uom && ` ${item.uom}`}
              </span>
            ),
          },
        ]}
      />
    </section>
  );
}

export function OwnerVoucherNoteItems({
  open,
  items,
  voucherType,
}: {
  open: boolean;
  items?: VoucherNoteItem[];
  voucherType: string;
}) {
  if (!open || !items) return null;
  return <VoucherNoteItems voucherType={voucherType} items={items} />;
}
