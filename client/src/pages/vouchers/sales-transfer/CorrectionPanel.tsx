import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { PostedTransfer } from "@shared/salesTransferDraft";
import { button, field } from "./StockPicker";

type Props = {
  orders: PostedTransfer[];
  source: number;
  disabled: boolean;
  setBusy: (busy: boolean) => void;
  complete: (id: string | null) => Promise<void>;
};
export function CorrectionPanel(props: Props) {
  const [id, select] = useState("");
  const order = props.orders.find((o) => o.id === id);
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Revise or reverse a posted transfer</summary>
      {props.disabled ? (
        <p>Save your current draft first.</p>
      ) : (
        <>
          <select
            className={field + " mt-3 w-full"}
            aria-label="Posted transfer"
            value={order?.id ?? ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Choose a transfer</option>
            {props.orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.number} · {o.destination} · USD {o.total}
              </option>
            ))}
          </select>
          {order && <Correction key={order.id + ":" + order.version} {...props} order={order} />}
        </>
      )}
    </details>
  );
}
function Correction({ order: o, source, setBusy, complete }: Props & { order: PostedTransfer }) {
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [date, setDate] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [requestKey] = useState(() => crypto.randomUUID());
  const [committed, markCommitted] = useState(false);
  if (o.blocked)
    return (
      <p role="alert">
        This order has receipt history or a changed trade. Review it in the linked trade or receipt correction workflow.
        Full cancellation is unavailable.
      </p>
    );
  const ready = !committed && confirmed && reason.trim().length >= 3 && evidence.trim().length >= 8 && date >= o.date;
  async function submit(mode: "reverse" | "replace") {
    if (
      !ready ||
      !window.confirm(
        "Reverse " +
          o.number +
          " for USD " +
          o.total +
          " and restore the original stock? " +
          (mode === "replace"
            ? "A new draft will open. Review its current costs and re-enter charges."
            : "No replacement will be created."),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await (
        await apiRequest("POST", "/api/stock-transfers/sales-drafts/correct", {
          source,
          orderId: o.id,
          version: o.version,
          requestKey,
          mode,
          date,
          reason,
          evidence,
          confirmGoodsNotReceived: confirmed,
          confirmNoRealCashReversal: confirmed,
        })
      ).json();
      if (result.state !== "reversed") throw new Error("Unverified result");
      markCommitted(true);
      try {
        await complete(result.replacementId);
      } catch {
        setError("Reversal posted. Reload to see the updated inventory and drafts.");
      }
    } catch (e) {
      setError(
        e instanceof Error && /^409/.test(e.message)
          ? e.message
          : "Could not verify the reversal. Refresh before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 grid gap-3">
      <p>
        {o.resold ? "Cancel the linked resale and" : "Withdraw the Properties PO and"} reverse the original journal.
        Restore USD {o.goods} of inventory to the original locations. The reversal remains on record.
      </p>
      <p>Revise creates a replacement draft at current costs. Re-enter any charges before confirming.</p>
      <label>
        Posting date
        <input
          className={field + " w-full"}
          type="date"
          min={o.date}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <label>
        Reason
        <input
          className={field + " w-full"}
          maxLength={180}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <label>
        Verification details (at least 8 characters)
        <textarea
          className={field + " w-full"}
          maxLength={700}
          value={evidence}
          onChange={(e) => setEvidence(e.target.value)}
        />
      </label>
      <label>
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I verified the
        goods were never received and checked the cash records. No cash payment will be reversed.
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!ready} onClick={() => submit("replace")}>
          Revise with replacement draft
        </button>
        <button
          type="button"
          className={button + " text-destructive"}
          disabled={!ready}
          onClick={() => submit("reverse")}
        >
          Reverse only
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
