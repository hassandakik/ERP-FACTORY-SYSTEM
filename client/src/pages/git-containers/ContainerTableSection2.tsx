// Extracted from ./ContainerTable.tsx
import { TableCell } from "@/components/ui/table";
import { InlineTextCell } from "./InlineCells";
import type { EnrichedContainerRow } from "@/pages/git-containers/gitContainerTypes";

export function ContainerTableSection2({ canEditRow, c }: { canEditRow: boolean; c: EnrichedContainerRow }) {
  return (
    <TableCell className="font-mono text-primary font-medium h-10">
      {canEditRow ? (
        <InlineTextCell id={c.id} field="numberPlate" value={c.numberPlate} width="90px" uppercase />
      ) : (
        c.numberPlate || "—"
      )}
    </TableCell>
  );
}
