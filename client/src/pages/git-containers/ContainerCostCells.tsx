// Extracted from ./ContainerTable.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { TableCell } from "@/components/ui/table";
import { type ContainerTableProps } from "./ContainerTableHeader";

export function ContainerCostCells({
  c,
  colVis,
}: {
  c: ContainerTableProps["containers"][number];
  colVis: ContainerTableProps["colVis"];
}) {
  const displayAmount = useDisplayUsdFormatter();
  const freight = parseFloat(c.poFreight ?? "0");
  return (
    <>
      {colVis.cost && (
        <TableCell className="text-end font-mono text-muted-foreground h-10">
          {c.grandTotal ? displayAmount(c.grandTotal, 0, 2) : "—"}
        </TableCell>
      )}
      {colVis.freight && (
        <TableCell className="text-end font-mono text-muted-foreground h-10">
          {freight > 0 ? displayAmount(freight, 0, 2) : "—"}
        </TableCell>
      )}
    </>
  );
}
