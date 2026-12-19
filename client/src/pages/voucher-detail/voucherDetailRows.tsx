import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type VoucherDetailData } from "./VoucherDetailParts";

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
            Ledger Entries
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="border rounded-lg overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow className="bg-muted/50">
                  <TableHead>Account Name</TableHead>
                  <TableHead className="text-end w-32">Debit</TableHead>
                  <TableHead className="text-end w-32">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(Array.isArray(data.entries) ? data.entries : []).map((entry, index) => (
                  <TableRow key={entry.id || index}>
                    <TableCell>
                      <div className="font-medium">{entry.ledgerAccountName}</div>
                      {entry.narration && (
                        <div className="text-xs text-muted-foreground/80 mt-0.5 italic">{entry.narration}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {entry.debitAmount > 0 ? formatAmount(entry.debitAmount) : ""}
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {entry.creditAmount > 0 ? formatAmount(entry.creditAmount) : ""}
                    </TableCell>
                  </TableRow>
                ))}

                {/* Totals */}
                <TableRow className="bg-primary/10 font-bold border-t-2">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-end font-mono">{formatAmount(data.totals.debit)}</TableCell>
                  <TableCell className="text-end font-mono">{formatAmount(data.totals.credit)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    )
  );
}
