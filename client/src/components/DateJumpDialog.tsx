import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalendarDays } from "lucide-react";
import { format, parse, isValid } from "date-fns";

import { getFormatSettings, type DateFormatPreference } from "@/lib/format/formatSettings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

function parseFlexibleDate(raw: string, preference: DateFormatPreference): Date | null {
  const input = raw.trim();
  if (!input) return null;
  const order = preference === "MM/DD/YYYY" ? "MM/dd" : "dd/MM";
  const patterns = ["yyyy-MM-dd", order + "/yyyy", order.replace("/", "-") + "-yyyy", order + "/yy"];
  if (/^\d{8}$/.test(input)) patterns.unshift(order.replace("/", "") + "yyyy");
  for (const pattern of patterns) {
    const date = parse(input, pattern, new Date());
    if (isValid(date) && date.getFullYear() > 1900) return date;
  }
  return null;
}

function DateJumpHint({
  displayDate,
  value,
  valid,
  preference,
}: {
  preference: DateFormatPreference;
  displayDate: string | null;
  value: string;
  valid: boolean;
}) {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
  if (displayDate && !valid) return <span className="text-destructive">{t("panels.dateOutsidePermitted")}</span>;
  if (displayDate) return <span className="text-foreground font-medium">{displayDate}</span>;
  if (value.trim())
    return <span className="text-destructive">{tNode("panels.unrecognisedDateTry", { preference })}</span>;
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
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <div className="flex gap-2 justify-end">
      <Button type="button" variant="outline" size="sm" onClick={onCancel}>
        {t("panels.cancel")}
      </Button>
      <Button type="button" size="sm" disabled={disabled} onClick={onConfirm} data-testid="button-date-jump-go">
        {t("panels.go")}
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
  const { t } = useModuleTranslation(panelsCatalog);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // Each F2 opening mounts a fresh view. Keep the displayed order stable while typing.
  const [preference] = useState(() => getFormatSettings().dateFormat);
  const parsed = parseFlexibleDate(value, preference);
  const isoDate = parsed ? format(parsed, "yyyy-MM-dd") : null;
  const displayDate = parsed ? format(parsed, preference === "MM/DD/YYYY" ? "MM/dd/yyyy" : "dd/MM/yyyy") : null;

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
        <GoDateDialogHeader />

        <div className="flex flex-col gap-3 pt-1">
          <div className="flex flex-col gap-1.5">
            <Input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={preference + " or " + preference.replaceAll("/", "")}
              aria-label={t("panels.dateJump")}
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
              <DateJumpHint
                preference={preference}
                displayDate={displayDate}
                value={value}
                valid={Boolean(isoDate && canConfirm(isoDate))}
              />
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

function GoDateDialogHeader() {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        {t("panels.goDate")}
      </DialogTitle>
    </DialogHeader>
  );
}

// The pinned authenticated shell still lazily mounts this compatibility entry.
// The scoped date navigation owns all keyboard handling; the shell mount is inert.
export function DateJumpDialog() {
  return null;
}
