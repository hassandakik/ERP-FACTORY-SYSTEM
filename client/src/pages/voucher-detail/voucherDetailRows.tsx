import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { type VoucherDetailData } from "./VoucherDetailParts";

export function renderEntries(
  data: VoucherDetailData,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"]
) {
  const amount = (value: number) => (value > 0 ? formatAmount(value) : "");
  return (
    data.entries.length > 0 &&
    data.items.length === 0 && (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Ledger Entries
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={data.entries}
            rowKey={(entry, index) => entry.id || index}
            columns={[
              {
                id: "account",
                header: "Account Name",
                cell: (entry) => (
                  <>
                    <div className="font-medium">{entry.ledgerAccountName}</div>
                    {entry.narration && (
                      <div className="text-xs text-muted-foreground/80 mt-0.5 italic">{entry.narration}</div>
                    )}
                  </>
                ),
                footer: "Total",
              },
              {
                id: "debit",
                header: "Debit",
                numeric: true,
                width: "8rem",
                cell: (entry) => amount(entry.debitAmount),
                footer: formatAmount(data.totals.debit),
              },
              {
                id: "credit",
                header: "Credit",
                numeric: true,
                width: "8rem",
                cell: (entry) => amount(entry.creditAmount),
                footer: formatAmount(data.totals.credit),
              },
            ]}
          />
        </CardContent>
      </Card>
    )
  );
}
