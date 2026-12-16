import { TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function renderTableHeader(showSoldPrice: boolean) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="text-xs py-2 px-3">Product</TableHead>
        <TableHead className="text-xs py-2 px-3 text-end">Bales</TableHead>
        <TableHead className="text-xs py-2 px-3 text-end">Weight (kg)</TableHead>
        <TableHead className="text-xs py-2 px-3 text-end">Avg Sell/Bale</TableHead>
        <TableHead className="text-xs py-2 px-3 text-end">Total Sell Value</TableHead>
        {showSoldPrice && (
          <>
            <TableHead className="text-xs py-2 px-3 text-end">Avg Sold Rate</TableHead>
            <TableHead className="text-xs py-2 px-3 text-end">Total Sold</TableHead>
          </>
        )}
      </TableRow>
    </TableHeader>
  );
}
