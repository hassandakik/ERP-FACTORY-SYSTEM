import { useEffect, useState } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { parsePeriodFilterDate } from "@/components/ui/period-filter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ReceiptFilterValues = { receivedFrom: string; receivedTo: string; sack: string };
export const EMPTY_RECEIPT_FILTERS: ReceiptFilterValues = { receivedFrom: "", receivedTo: "", sack: "" };

export function appendReceiptFilters(params: URLSearchParams, filters: ReceiptFilterValues): URLSearchParams {
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
  return params;
}

function ReceiptDatePicker({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const { dateFormat, formatDisplayDate } = useDateFormat();
  const [open, setOpen] = useState(false);
  const selected = parsePeriodFilterDate(value);
  return (
    <div className="min-w-0 space-y-1 text-xs font-medium text-muted-foreground">
      <span>{label}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" aria-label={label}
            className="h-9 w-full min-w-0 justify-between gap-2 font-normal">
            <span className="truncate">{selected ? formatDisplayDate(value) : dateFormat.toLowerCase()}</span>
            <CalendarIcon className="h-4 w-4 shrink-0 opacity-70" />
          </Button>
        </DialogTrigger>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-fit p-0">
          <DialogHeader className="px-4 pt-4">
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          <DialogBody className="px-2 sm:px-3">
            <Calendar mode="single" selected={selected} defaultMonth={selected ?? new Date()}
              onSelect={(date) => {
                if (!date) return;
                onChange(format(date, "yyyy-MM-dd"));
                setOpen(false);
              }} required initialFocus />
          </DialogBody>
          <div className="flex justify-end px-4 pb-4">
            <Button type="button" size="sm" variant="outline" onClick={() => {
              onChange("");
              setOpen(false);
            }}>Clear date</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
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
        <ReceiptDatePicker label="Received from" value={draft.receivedFrom}
          onChange={(receivedFrom) => setDraft((previous) => ({ ...previous, receivedFrom }))} />
        <ReceiptDatePicker label="Received to" value={draft.receivedTo}
          onChange={(receivedTo) => setDraft((previous) => ({ ...previous, receivedTo }))} />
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
