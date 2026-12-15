import type { Catalog, Draft } from "@shared/salesTransferDraft";

interface PreviewProps {
  data: Catalog;
  draft: Draft;
  currentValue: string;
  problem: boolean;
}

export function SourcePreview({ data, draft, currentValue, problem }: PreviewProps) {
  const snapshot = data.drafts.find((d) => d.id === draft.id);
  const supplier = data.suppliers.find((s) => s.id === draft.supplier);
  if (!snapshot || snapshot.version !== draft.version || !supplier) {
    return <p role="alert">Reopen the current draft to review its supplier and stock.</p>;
  }
  if (problem || !snapshot.savedValue || snapshot.savedValue !== currentValue) {
    return <p role="alert">Stock or cost needs review. Refresh and save an updated draft.</p>;
  }
  if (data.currency !== "USD") return <p>Sales transfer posting currently requires a USD source company.</p>;
  return (
    <section aria-label="Source journal preview" className="mt-4 space-y-2 border-t pt-3 text-sm">
      <h3 className="font-medium">Source journal preview · {draft.number}</h3>
      <table className="w-full text-right tabular-nums">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="text-left">Account</th>
            <th>Debit (USD)</th>
            <th>Credit (USD)</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b">
            <td className="break-words py-2 text-left">{supplier.name}</td>
            <td>{snapshot.savedValue}</td>
            <td>—</td>
          </tr>
          <tr>
            <td className="py-2 text-left">Sold Stock · Direct Expenses</td>
            <td>—</td>
            <td>{snapshot.savedValue}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Inventory decrease of USD {snapshot.savedValue}. No voucher has been posted. Confirmation requires the linked
        Properties OTW purchase order.
      </p>
    </section>
  );
}
