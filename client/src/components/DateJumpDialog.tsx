import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalendarDays } from "lucide-react";
import { format, parse, isValid } from "date-fns";

function parseFlexibleDate(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD
  let d = parse(s, "yyyy-MM-dd", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  // DD/MM/YYYY
  d = parse(s, "dd/MM/yyyy", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  // D/M/YYYY
  d = parse(s, "d/M/yyyy", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  // DD-MM-YYYY
  d = parse(s, "dd-MM-yyyy", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  // DDMMYYYY (no separator — fast keyboard entry)
  if (/^\d{8}$/.test(s)) {
    d = parse(s, "ddMMyyyy", new Date());
    if (isValid(d) && d.getFullYear() > 1900) return d;
  }

  // DD/MM/YY
  d = parse(s, "dd/MM/yy", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  // D/M/YY
  d = parse(s, "d/M/yy", new Date());
  if (isValid(d) && d.getFullYear() > 1900) return d;

  return null;
}

function DateJumpHint({ displayDate, value, valid }: { displayDate: string | null; value: string; valid: boolean }) {
  if (displayDate && !valid) return <span className="text-destructive">Date is outside the permitted range</span>;
  if (displayDate) return <span className="text-foreground font-medium">{displayDate}</span>;
  if (value.trim()) return <span className="text-destructive">Unrecognised date — try DD/MM/YYYY</span>;
  return "Type a date and press Enter";
}

function DateJumpActions({
  disabled,
  onCancel,
  onConfirm,
}: {
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="flex gap-2 justify-end">
      <Button type="button" variant="outline" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="button" size="sm" disabled={disabled} onClick={onConfirm} data-testid="button-date-jump-go">
        Go
      </Button>
    </div>
  );
}

export function DateJumpDialogView({
  open,
  onOpenChange,
  onConfirm,
  canConfirm = () => true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (date: string) => void;
  canConfirm?: (date: string) => boolean;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const parsed = parseFlexibleDate(value);
  const isoDate = parsed ? format(parsed, "yyyy-MM-dd") : null;
  const displayDate = parsed ? format(parsed, "dd MMM yyyy") : null;

  useEffect(() => {
    if (!open) return;
    const timeout = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timeout);
  }, [open]);

  const handleConfirm = () => {
    if (!isoDate || !canConfirm(isoDate)) return;
    onConfirm(isoDate);
    onOpenChange(false);
    setValue("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setValue("");
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            Go to Date
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3 pt-1">
          <div className="flex flex-col gap-1.5">
            <Input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="DD/MM/YYYY or DDMMYYYY"
              aria-label="Date to jump to"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleConfirm();
                }
                if (e.key === "Escape") {
                  onOpenChange(false);
                  setValue("");
                }
              }}
              data-testid="input-date-jump"
              className="text-base"
            />
            <p className="text-xs text-muted-foreground min-h-5">
              <DateJumpHint displayDate={displayDate} value={value} valid={Boolean(isoDate && canConfirm(isoDate))} />
            </p>
          </div>

          <DateJumpActions
            disabled={!isoDate || !canConfirm(isoDate)}
            onConfirm={handleConfirm}
            onCancel={() => {
              onOpenChange(false);
              setValue("");
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// The pinned authenticated shell still lazily mounts this compatibility entry.
// The scoped date navigation owns all keyboard handling; the shell mount is inert.
export function DateJumpDialog() {
  return null;
}
