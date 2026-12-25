/**
 * DateCellInput — extracted sub-component.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */
import { formatTrackingDay } from "@/lib/format/dates";
import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";

export function DateCellInput({
  value,
  placeholder,
  onSave,
  testId,
}: {
  value: string;
  placeholder?: string;
  onSave: (v: string) => void;
  testId?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  if (!editing) {
    const display = formatTrackingDay(value);
    return (
      <button
        type="button"
        className="shipping-editable cursor-pointer hover:text-foreground text-sm text-start"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        data-testid={testId}
      >
        {display !== "—" ? display : <span className="text-muted-foreground italic text-xs">{placeholder || "—"}</span>}
      </button>
    );
  }
  return (
    <Input
      autoFocus
      type="date"
      className="h-7 text-xs w-36"
      aria-label={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        onSave(draft);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          onSave(draft);
          setEditing(false);
        }
        if (e.key === "Escape") setEditing(false);
      }}
    />
  );
}

// ─── Documents Modal ───────────────────────────────────────────────────────────
