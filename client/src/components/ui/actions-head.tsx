import { TableHead } from "@/components/ui/table";

/** The heading of a table's column of row buttons: named, though nothing is shown. */
export function ActionsHead({ className }: { className?: string }) {
  return (
    <TableHead className={className}>
      <span className="sr-only">Actions</span>
    </TableHead>
  );
}
