// Extracted from ./PropertyRentalUnitsTable.tsx
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Pencil } from "lucide-react";

export function PropertyRentalGroupHeaderRow({
  group,
  count,
  total,
  onRename,
  renameTestId,
  columnCount = 12,
}: {
  group: string;
  count?: number;
  /** Unfiltered group size; shown as "count of total" while a column rule is active. */
  total?: number;
  onRename?: () => void;
  renameTestId: string;
  columnCount?: number;
}) {
  return (
    <TableRow>
      <TableCell colSpan={columnCount} className="bg-muted font-semibold">
        <div className="flex min-h-7 items-center gap-2">
          <span>{group}</span>
          {onRename && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              onClick={onRename}
              title={`Rename ${group}`}
              aria-label={`Rename location group ${group}`}
              data-testid={renameTestId}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          {count !== undefined && (
            <span className="ms-auto font-normal text-muted-foreground tabular-nums">
              {total === undefined ? count : `${count} of ${total}`} {(total ?? count) === 1 ? "unit" : "units"}
            </span>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
