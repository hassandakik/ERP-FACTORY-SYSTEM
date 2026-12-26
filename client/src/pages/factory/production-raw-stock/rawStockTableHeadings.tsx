// Extracted from ./RawStockTable.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "../shared/ActionsTableHead";
import { FactoryRawMessage } from "@/i18n/catalog/factory-raw";

export function renderTableHeader() {
  return (
    <TableHeader className="bg-muted  ">
      <TableRow className="hover:bg-transparent">
        <TableHead className="w-[300px] py-3 text-[11px] font-bold uppercase tracking-wide">
          <FactoryRawMessage k="factory-raw.sourceSupplier" />
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">
          <FactoryRawMessage k="factory-raw.totalReceived" />
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">
          <FactoryRawMessage k="factory-raw.totalUsed" />
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide text-foreground">
          <FactoryRawMessage k="factory-raw.availableFree" />
        </TableHead>
        <TableHead className="py-3 text-end text-[11px] font-bold uppercase tracking-wide">
          <FactoryRawMessage k="factory-raw.value" />
        </TableHead>
        <ActionsTableHead className="w-[120px] py-3" />
      </TableRow>
    </TableHeader>
  );
}
