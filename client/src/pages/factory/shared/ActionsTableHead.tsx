// Header cell for a table's row-actions or row-select column: visually empty, named for assistive tech.
import { TableHead } from "@/components/ui/table";

export function ActionsTableHead({ className, label = "Actions" }: { className?: string; label?: string }) {
  return (
    <TableHead className={className}>
      <span className="sr-only">{label}</span>
    </TableHead>
  );
}
