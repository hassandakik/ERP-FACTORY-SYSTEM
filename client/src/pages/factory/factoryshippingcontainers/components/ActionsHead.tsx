import { TableHead } from "@/components/ui/table";

/** Header of a table's actions column: no visible title, but a name for screen readers. */
export function ActionsHead({ className }: { className?: string }) {
  return (
    <TableHead className={className}>
      <span className="sr-only">Actions</span>
    </TableHead>
  );
}
