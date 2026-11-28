import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ReceiptFilterValues = { receivedFrom: string; receivedTo: string; sack: string };
export const EMPTY_RECEIPT_FILTERS: ReceiptFilterValues = { receivedFrom: "", receivedTo: "", sack: "" };

export function appendReceiptFilters(params: URLSearchParams, filters: ReceiptFilterValues): URLSearchParams {
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
  return params;
}

export function RetailReceiptFilterFields({ value, onChange }: {
  value: ReceiptFilterValues;
  onChange: (filters: ReceiptFilterValues) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const invalidRange = Boolean(draft.receivedFrom && draft.receivedTo && draft.receivedFrom > draft.receivedTo);
  return (
    <div className="space-y-1">
      <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Received from</span>
          <Input type="date" aria-label="Received from" value={draft.receivedFrom}
            onChange={(event) => setDraft((previous) => ({ ...previous, receivedFrom: event.target.value }))} />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Received to</span>
          <Input type="date" aria-label="Received to" value={draft.receivedTo}
            onChange={(event) => setDraft((previous) => ({ ...previous, receivedTo: event.target.value }))} />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Sack reference</span>
          <Input value={draft.sack} maxLength={100} placeholder="SACK-001 or SACK-ID-…"
            aria-label="Filter by sack reference"
            onChange={(event) => setDraft((previous) => ({ ...previous, sack: event.target.value }))} />
        </label>
        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={invalidRange} onClick={() => onChange({ ...draft, sack: draft.sack.trim() })}>Apply</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => {
            setDraft(EMPTY_RECEIPT_FILTERS);
            onChange(EMPTY_RECEIPT_FILTERS);
          }}>Clear</Button>
        </div>
      </div>
      {invalidRange && <p role="alert" className="text-xs text-destructive">Received from must be on or before Received to.</p>}
    </div>
  );
}
