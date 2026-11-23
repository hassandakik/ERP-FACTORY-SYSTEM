// Extracted from ./ContainerTable.tsx
import { TableCell } from "@/components/ui/table";
import { InlineTextCell } from "./InlineCells";
import type { EnrichedContainerRow } from "@/pages/git-containers/gitContainerTypes";

export function ContainerTableSection3({ c, canEditRow }: { c: EnrichedContainerRow; canEditRow: boolean }) {
  return (
    <TableCell className="h-10">
      <span className="truncate block max-w-[100px]" title={c.trackingLocation ?? ""}>
        {canEditRow ? (
          <InlineTextCell id={c.id} field="trackingLocation" value={c.trackingLocation} width="100px" />
        ) : (
          c.trackingLocation || "—"
        )}
      </span>
    </TableCell>
  );
}
