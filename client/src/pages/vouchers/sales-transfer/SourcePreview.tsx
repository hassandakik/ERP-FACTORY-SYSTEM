import { preview, type InputCharge } from "@shared/salesTransferCharges";
import { ChargeEditor } from "./ChargeEditor";
import { useState } from "react";
import type { Catalog, Draft } from "@shared/salesTransferDraft";

interface PreviewProps {
  data: Catalog;
  draft: Draft;
  currentValue: string;
  problem: boolean;
  onConfirm: (supplier: number, charges: InputCharge[]) => void;
}

export function SourcePreview({ data, draft, currentValue, problem, onConfirm }: PreviewProps) {
  const [charges, setCharges] = useState<InputCharge[]>([]);
  const [partner, setPartner] = useState(0);
  const choices = data.poSuppliers?.filter((s) => s.company === draft.properties) ?? [];
  const company = data.properties.find((c) => c.id === draft.properties);
  const selected = choices.find((s) => s.id === partner);
  const snapshot = data.drafts.find((d) => d.id === draft.id);
  const supplier = data.suppliers.find((s) => s.id === draft.supplier);
  if (!snapshot || snapshot.version !== draft.version || !supplier) {
    return <p role="alert">Reopen the current draft to review its supplier and stock.</p>;
  }
  if (problem || !snapshot.savedValue || snapshot.savedValue !== currentValue) {
    return <p role="alert">Stock or cost needs review. Refresh and save an updated draft.</p>;
  }
  const total = preview(snapshot.savedValue, charges);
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
            <td>{total ?? "—"}</td>
            <td>—</td>
          </tr>
          <tr>
            <td className="py-2 text-left">Sold Stock · Direct Expenses</td>
            <td>—</td>
            <td>{snapshot.savedValue}</td>
          </tr>
          {charges.map((c) => (
            <tr key={c.id}>
              <td className="text-left">
                {c.type} · {data.payees?.find((p) => p.id === c.accountId)?.name || "Select account"}
              </td>
              <td>—</td>
              <td>{c.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Confirming deducts USD {snapshot.savedValue} from inventory and creates one OTW PO in {company?.name}. Resale
        and offloading remain pending.
      </p>
      <ChargeEditor base={snapshot.savedValue} rows={charges} change={setCharges} payees={data.payees ?? []} />
      {choices.length ? (
        <>
          <label className="block">
            Properties PO supplier
            <select
              aria-label="Properties PO supplier"
              className="mt-1 block min-h-11 w-full rounded-md border bg-background px-2"
              value={partner}
              onChange={(e) => setPartner(Number(e.target.value))}
            >
              <option value={0}>Select supplier</option>
              {choices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!selected || !total}
            className="min-h-11 rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-50"
            onClick={() => {
              if (
                selected &&
                total &&
                window.confirm(
                  "Post " +
                    draft.number +
                    " for USD " +
                    total +
                    " and create an OTW PO in " +
                    company?.name +
                    " for " +
                    selected.name +
                    "?",
                )
              )
                onConfirm(selected.id, charges);
            }}
          >
            Confirm transfer and create OTW PO
          </button>
        </>
      ) : (
        <p>To confirm, check your Properties admin or owner access and active suppliers.</p>
      )}
    </section>
  );
}
