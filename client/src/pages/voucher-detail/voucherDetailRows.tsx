import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { type VoucherDetailData } from "./VoucherDetailParts";
import { voucherListsText, VoucherListsMessage } from "@/i18n/catalog/voucher-lists";

export function renderEntries(
  data: VoucherDetailData,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"]
) {
  return (
    data.entries.length > 0 &&
    data.items.length === 0 && (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <FileText className="h-4 w-4" />
            <VoucherListsMessage k="voucher-lists.ledgerEntries" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="border rounded-lg overflow-x-auto">
            <DataTable
              rows={data.entries}
              rowKey={(entry, index) => entry.id || index}
              mobileLayout="cards"
              columns={[
                {
                  id: "account",
                  header: voucherListsText("voucher-lists.accountName"),
                  footer: voucherListsText("voucher-lists.total"),
                  cell: (entry) => (
                    <>
                      <div className="font-medium">{entry.ledgerAccountName}</div>
                      {entry.narration && (
                        <div className="text-xs text-muted-foreground/80 mt-0.5 italic">{entry.narration}</div>
                      )}
                    </>
                  ),
                },
                {
                  id: "debit",
                  header: voucherListsText("voucher-lists.debit"),
                  numeric: true,
                  width: "8rem",
                  className: "font-mono",
                  cell: (entry) => (entry.debitAmount > 0 ? formatAmount(entry.debitAmount) : ""),
                  footer: formatAmount(data.totals.debit),
                },
                {
                  id: "credit",
                  header: voucherListsText("voucher-lists.credit"),
                  numeric: true,
                  width: "8rem",
                  className: "font-mono",
                  cell: (entry) => (entry.creditAmount > 0 ? formatAmount(entry.creditAmount) : ""),
                  footer: formatAmount(data.totals.credit),
                },
              ]}
            />
          </div>
        </CardContent>
      </Card>
    )
  );
}
