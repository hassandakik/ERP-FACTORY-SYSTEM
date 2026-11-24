// Extracted from ./ContainerTable.tsx
import { TableCell } from "@/components/ui/table";
import { InlineTextCell } from "./InlineCells";
import type { EnrichedContainerRow } from "@/pages/git-containers/gitContainerTypes";

export function ContainerTrackingNotesCell({ c, canEditRow }: { c: EnrichedContainerRow; canEditRow: boolean }) {
  return (
    <TableCell className="h-10">
      <span className="truncate block max-w-[110px]" title={c.trackingDescription ?? ""}>
        {canEditRow ? (
          <InlineTextCell id={c.id} field="trackingDescription" value={c.trackingDescription} width="110px" />
        ) : (
          c.trackingDescription || "—"
        )}
      </span>
    </TableCell>
  );
}
