// Extracted from ./RawStockTable.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "../shared/ActionsTableHead";

export function renderTableHeader() {
  return (
    <TableHeader className="bg-slate-100 dark:bg-slate-800  ">
      <TableRow className="hover:bg-transparent">
        <TableHead className="w-[300px] py-3 text-[11px] font-bold uppercase tracking-wide">
          Source / Supplier
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">Total Received</TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">Total Used</TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide text-foreground">
          Available (Free)
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">Value</TableHead>
        <ActionsTableHead className="w-[120px] py-3" />
      </TableRow>
    </TableHeader>
  );
}
