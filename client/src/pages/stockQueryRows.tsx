// Extracted from ./StockQuery.tsx
import { Badge } from "@/components/ui/badge";
import { Package } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";

interface StockItem {
  id: number;
  code: string;
  name: string;
  uom: string;
  stockGroupId: number | null;
  active: boolean;
}

export interface PagedStockItems {
  data: StockItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function renderTableRow(
  item: { id: number; code: string; name: string; active: boolean },
  handleItemClick: (item: { id: number }) => void
) {
  return (
    <TableRow
      key={item.id}
      className="border-t hover:bg-muted/30 transition-colors cursor-pointer"
      onClick={() => handleItemClick(item)}
      data-testid={`row-stock-item-${item.id}`}
    >
      <TableCell className="px-4 py-3 text-muted-foreground font-mono text-xs" data-testid={`code-${item.id}`}>
        {item.code}
      </TableCell>
      <TableCell className="px-4 py-3 font-medium" data-testid={`button-item-name-${item.id}`}>
        <div className="flex items-center gap-2">
          <Package className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          {item.name}
        </div>
      </TableCell>
      <TableCell className="px-4 py-3" data-testid={`status-${item.id}`}>
        <Badge variant={item.active ? "default" : "secondary"} className="text-xs">
          {item.active ? "Active" : "Inactive"}
        </Badge>
      </TableCell>
    </TableRow>
  );
}
