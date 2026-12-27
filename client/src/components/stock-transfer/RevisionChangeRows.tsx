import { formatQuantity } from "@/lib/format";

export interface RevisionChange {
  stockItemName: string;
  originalQuantity: number;
  delta: number;
  newQuantity: number;
}

/** One line per changed item: quantity before, the difference, and quantity after. */
export function RevisionChangeRows({ items }: { items: RevisionChange[] }) {
  return (
    <tbody>
      {items.map((item, idx) => (
        <tr key={idx} className="border-t">
          <td className="p-2 font-medium truncate max-w-[120px]">{item.stockItemName}</td>
          <td className="p-2 text-end font-mono text-muted-foreground">{formatQuantity(item.originalQuantity, 0)}</td>
          <td
            className={`p-2 text-end font-mono font-semibold ${item.delta > 0 ? "text-success-soft-foreground" : "text-destructive"}`}
          >
            {item.delta > 0 ? "+" : ""}
            {formatQuantity(item.delta, 0)}
          </td>
          <td className="p-2 text-end font-mono">{formatQuantity(item.newQuantity, 0)}</td>
        </tr>
      ))}
    </tbody>
  );
}
