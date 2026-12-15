import { kinds, preview, type InputCharge } from "@shared/salesTransferCharges";
import type { Choice } from "@shared/salesTransferDraft";

const field = "min-h-10 min-w-0 rounded-md border bg-background px-2";
export function ChargeEditor({
  payees,
  rows,
  change,
  base,
}: {
  payees: Choice[];
  rows: InputCharge[];
  change: (next: InputCharge[]) => void;
  base: string;
}) {
  const total = preview(base, rows);
  function patch(id: string, values: Partial<InputCharge>) {
    change(rows.map((r) => (r.id === id ? { ...r, ...values } : r)));
  }
  return (
    <div className="w-full min-w-0 space-y-2 rounded-md bg-muted/40 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Additional charges</strong>
        <button
          type="button"
          className={field}
          onClick={() =>
            change([...rows, { id: crypto.randomUUID(), type: "Freight", accountId: 0, note: "", amount: "" }])
          }
        >
          + Add charge
        </button>
      </div>
      {rows.length > 0 && (
        <p>Each charge credits the selected account and increases the PO total. Charges are saved when you confirm.</p>
      )}
      {rows.length > 0 && !payees.length && <p role="alert">No active payable or agent accounts are available.</p>}
      {rows.map((r, i) => (
        <div key={r.id} className="grid min-w-0 gap-2 border-t pt-2 lg:grid-cols-2">
          <select
            className={field}
            aria-label={"Charge type " + (i + 1)}
            value={r.type}
            onChange={(e) => patch(r.id, { type: e.target.value as InputCharge["type"] })}
          >
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            className={field}
            aria-label={"Credit account " + (i + 1)}
            value={r.accountId}
            onChange={(e) => patch(r.id, { accountId: Number(e.target.value) })}
          >
            <option value={0}>Select account to credit</option>
            {payees.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            className={field}
            inputMode="decimal"
            placeholder="Amount in USD"
            aria-label={"Charge amount " + (i + 1)}
            value={r.amount}
            onChange={(e) => patch(r.id, { amount: e.target.value })}
          />
          <input
            className={field}
            maxLength={140}
            placeholder="Note (optional)"
            aria-label={"Charge note " + (i + 1)}
            value={r.note}
            onChange={(e) => patch(r.id, { note: e.target.value })}
          />
          <button
            type="button"
            className="min-h-9 justify-self-start text-destructive"
            onClick={() => change(rows.filter((c) => c.id !== r.id))}
          >
            Remove charge {i + 1}
          </button>
        </div>
      ))}
      {total ? (
        <p className="font-medium tabular-nums">PO total · USD {total}</p>
      ) : (
        <p role="alert">Choose an account and enter a positive USD amount with up to two decimal places.</p>
      )}
    </div>
  );
}
