import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";

const number = (value: number, digits = 2) => formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: digits });
/** Screen-only browsing view; the original signed/print rows are left intact. */
export function FilteredInvoiceLines({ m, v, rows }: {
  m: FactoryInvoiceDetailPageModel;
  v: FactoryInvoiceView;
  rows: readonly OrderLine[];
}) {
  return (
    <div className="print:hidden" data-testid="invoice-filtered-lines">
      {m.canChange && <p className="px-3 py-2 text-xs text-muted-foreground">Read-only filtered view. Clear column filters to edit prices.</p>}
      <Table mobileLayout="cards">
        <TableHeader><TableRow>
          <TableHead>#</TableHead><TableHead>Article Code</TableHead><TableHead>Bale Name</TableHead>
          <TableHead className="text-end">Qty</TableHead><TableHead className="text-end">Weight/Bale</TableHead>
          <TableHead className="text-end">Total Weight</TableHead>
          {m.isAdmin && <><TableHead className="text-end">{v.sortedLines.some(l => l.pricingMode === "per_kg") ? "Price/KG" : "Price/Bale"}</TableHead><TableHead className="text-end">Total Price</TableHead></>}
        </TableRow></TableHeader>
        <TableBody>
          {rows.length === 0 && <TableRow><TableCell colSpan={m.isAdmin ? 8 : 6} className="py-6 text-center text-muted-foreground">No invoice lines match the column filters.</TableCell></TableRow>}
          {rows.map((line, index) => {
            const rate = line.pricingMode === "per_kg"
              ? Number(line.totalPrice) > 0 && Number(line.totalWeight) > 0
                ? Number(line.totalPrice) / Number(line.totalWeight) : Number(line.pricePerKg || 0)
              : Number(line.pricePerBale || 0);
            return <TableRow key={line.articleCode + ":" + index} data-testid={"row-filtered-invoice-line-" + index}>
              <TableCell>{v.sortedLines.indexOf(line) + 1}</TableCell>
              <TableCell className="font-mono">{line.articleCode}</TableCell>
              <TableCell><button type="button" className="text-start hover:underline font-medium" onClick={() => m.setBaleRefArticle({ code: line.articleCode, name: line.baleName })}>{line.baleName}</button></TableCell>
              <TableCell className="text-end font-mono">{line.qty}</TableCell>
              <TableCell className="text-end font-mono">{number(Number(line.weightPerBale || 0))}</TableCell>
              <TableCell className="text-end font-mono">{number(Number(line.totalWeight || 0))}</TableCell>
              {m.isAdmin && <><TableCell className="text-end font-mono">{number(rate, 4)}</TableCell><TableCell className="text-end font-mono">{number(Number(line.totalPrice || 0))}</TableCell></>}
            </TableRow>;
          })}
        </TableBody>
      </Table>
    </div>
  );
}
