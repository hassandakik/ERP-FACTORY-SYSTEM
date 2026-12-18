// Extracted from ./FactorySupplierReturns.tsx
import { SupplierReturnPreviewRow } from "./SupplierReturnPreviewRow";
import { useFactorySupplierReturnsState } from "./useFactorySupplierReturnsState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function FactorySupplierReturnsContent({
  addAllocation,
  busy,
  changeAllocation,
  combined,
  copy,
  preview,
  receipt,
  removeAllocation,
}: Pick<
  ReturnType<typeof useFactorySupplierReturnsState>,
  "addAllocation" | "busy" | "changeAllocation" | "combined" | "copy" | "preview" | "receipt" | "removeAllocation"
>) {
  return (
    <MobileCardsTable className="w-full text-sm">
      <thead className="bg-muted">
        <tr>
          {[
            copy.row,
            copy.article,
            copy.qty,
            copy.source,
            copy.offloaded,
            copy.returned,
            copy.remaining,
            copy.stock,
            copy.costs,
            copy.status,
          ].map((h) => (
            <th key={h} className="text-start p-2 whitespace-nowrap">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {combined.entries.map((entry) => {
          const row = preview.find((item) => item.row === entry.row.row);
          if (!row) return null;
          return (
            <SupplierReturnPreviewRow
              key={row.row}
              entry={entry}
              row={row}
              ctx={{ addAllocation, busy, changeAllocation, combined, copy, receipt, removeAllocation }}
            />
          );
        })}
      </tbody>
    </MobileCardsTable>
  );
}
