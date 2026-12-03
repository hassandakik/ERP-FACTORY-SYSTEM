import { TableHead } from "@/components/ui/table";

/** The narrow header over the expand chevrons, named for screen readers. */
export function ExpandHeadCell() {
  return (
    <TableHead className="w-6">
      <span className="sr-only">Details</span>
    </TableHead>
  );
}
