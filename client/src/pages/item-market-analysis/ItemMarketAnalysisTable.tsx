import { ErpListTable } from "@/erp-core";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { MarketGroupRows, MarketItemRows } from "./ItemMarketAnalysisRows";

function MarketTableHead({ m }: { m: ItemMarketAnalysisModel }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>Item</TableHead>
        {m.multiCompany && <TableHead>Company</TableHead>}
        <TableHead className="text-end">Imports</TableHead>
        <TableHead className="text-end">Imported Qty</TableHead>
        <TableHead className="text-end">
          {m.includeOffloadingCost ? "Purchase + Offloading" : "Purchase Value"}
        </TableHead>
        <TableHead className="text-end">{m.includeOffloadingCost ? "Avg Cost + Offloading" : "Avg Purchase"}</TableHead>
        <TableHead className="text-end">Sold Qty</TableHead>
        <TableHead className="text-end">Avg Sell</TableHead>
        <TableHead className="text-end">Revenue</TableHead>
        <TableHead className="text-end">Profit</TableHead>
        <TableHead className="text-end">Margin</TableHead>
        {m.multiCompany && <TableHead>Top Profit Company</TableHead>}
        <TableHead>Status</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function ItemMarketAnalysisTable({ m }: { m: ItemMarketAnalysisModel }) {
  return (
    <div className="overflow-x-auto">
      <ErpListTable
        pageKey="market-analysis"
        companyId={m.selectedCompany?.id}
        mobileLayout="cards"
        scrollLabel="Market price analysis"
      >
        <MarketTableHead m={m} />
        <TableBody>
          {m.isLoading &&
            Array.from({ length: 6 }).map((_, index) => (
              <TableRow key={index}>
                <TableCell colSpan={m.multiCompany ? 13 : 11}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))}

          {!m.isLoading &&
            m.multiCompany &&
            m.visibleGroupedRows.map((group) => <MarketGroupRows key={group.itemKey} group={group} m={m} />)}

          {!m.isLoading &&
            !m.multiCompany &&
            m.visibleRows.map((row) => <MarketItemRows key={`${row.companyId}:${row.stockItemId}`} row={row} m={m} />)}

          {!m.isLoading && (m.multiCompany ? m.groupedRows.length === 0 : m.rows.length === 0) && (
            <TableRow>
              <TableCell colSpan={m.multiCompany ? 13 : 11} className="py-10 text-center text-sm text-muted-foreground">
                {m.columnRules.noMatches
                  ? "No items match the column filters."
                  : "No imported or sold items match these filters."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </ErpListTable>
    </div>
  );
}
