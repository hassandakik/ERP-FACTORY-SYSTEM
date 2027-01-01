// Columns shared by the scheduled containers and container availability tables: a row turns into fields
// while it is edited, and one more row of fields adds an entry.
import type { KeyboardEvent, ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { factoryLoadingText } from "@/i18n/catalog/factory-loading";

type ScheduleField = "date" | "company" | "count" | "note" | "details";

/** The fields of the row being typed: one that is edited, or the new one. */
export type ScheduleDraft = Record<ScheduleField, { value: string; onChange: (value: string) => void }> & {
  onKeyDown: (event: KeyboardEvent) => void;
  onSave: () => void;
  saveDisabled: boolean;
  onCancel: () => void;
};

export interface ScheduleEntry {
  id: number;
  date: string;
  shippingCompany: string;
  note: string | null;
  details: string | null;
}

export type ScheduleTableRow<Entry extends ScheduleEntry> = { kind: "entry"; entry: Entry } | { kind: "add" };

interface ScheduleColumnContext<Entry extends ScheduleEntry> {
  t: typeof factoryLoadingText;
  /** "scheduled" or "avail", as used in the test ids. */
  testId: string;
  countLabel: string;
  count: (entry: Entry) => number;
  editingId: number | null;
  editDraft: ScheduleDraft | null;
  newDraft: ScheduleDraft;
  actions: (entry: Entry) => ReactNode;
}

/** The typed fields of a draft and how each changes it; the count has another name in each table. */
export function draftFields<Draft extends { date: string; shippingCompany: string; note: string; details: string }>(
  draft: Draft,
  change: (next: Draft) => void,
  count: ScheduleDraft["count"]
) {
  return {
    date: { value: draft.date, onChange: (date: string) => change({ ...draft, date }) },
    company: {
      value: draft.shippingCompany,
      onChange: (shippingCompany: string) => change({ ...draft, shippingCompany }),
    },
    count,
    note: { value: draft.note, onChange: (note: string) => change({ ...draft, note }) },
    details: { value: draft.details, onChange: (details: string) => change({ ...draft, details }) },
  };
}

/** The entries, with the row that adds one at the end while it is open. */
export function scheduleRows<Entry extends ScheduleEntry>(
  entries: Entry[],
  adding: boolean
): ScheduleTableRow<Entry>[] {
  const rows = entries.map((entry): ScheduleTableRow<Entry> => ({ kind: "entry", entry }));
  return adding ? [...rows, { kind: "add" }] : rows;
}

/** Clicking an entry edits it, for people who may change records. */
export function scheduleRowProps<Entry extends ScheduleEntry>(
  row: ScheduleTableRow<Entry>,
  { editingId, startEdit, testId }: { editingId: number | null; startEdit?: (entry: Entry) => void; testId: string }
) {
  if (row.kind === "add" || row.entry.id === editingId) return { className: "bg-muted/30" };
  return {
    className: startEdit ? "hover-elevate cursor-pointer" : undefined,
    onClick: startEdit ? () => startEdit(row.entry) : undefined,
    "data-testid": `${testId}-${row.entry.id}`,
  };
}

export function scheduleColumns<Entry extends ScheduleEntry>(
  context: ScheduleColumnContext<Entry>
): DataTableColumn<ScheduleTableRow<Entry>>[] {
  const { t, testId, countLabel, count, editingId, editDraft, newDraft, actions } = context;
  /** The fields of a row being typed, or null for a row that is only read. */
  const typed = (row: ScheduleTableRow<Entry>) => {
    if (row.kind === "add") return { draft: newDraft, isNew: true, prefix: `new-${testId}`, suffix: "" };
    if (!editDraft || row.entry.id !== editingId) return null;
    return { draft: editDraft, isNew: false, prefix: testId, suffix: `-${row.entry.id}` };
  };
  const column = (
    field: ScheduleField,
    header: string,
    read: (entry: Entry) => ReactNode,
    placeholder?: string
  ): DataTableColumn<ScheduleTableRow<Entry>> => ({
    id: field,
    header,
    cell: (row) => {
      const entry = typed(row);
      if (!entry) return row.kind === "entry" && read(row.entry);
      return (
        <DraftField
          field={field}
          label={header}
          draft={entry.draft}
          isNew={entry.isNew}
          placeholder={placeholder}
          testId={`input-${entry.prefix}-${field}${entry.suffix}`}
        />
      );
    },
  });
  return [
    { ...column("date", t("factory-loading.date"), (entry) => entry.date), width: "9rem" },
    column(
      "company",
      t("factory-loading.shippingCompany"),
      (entry) => entry.shippingCompany,
      t("factory-loading.eGMaersk")
    ),
    { ...column("count", countLabel, count), width: "10rem" },
    {
      ...column("note", t("factory-loading.note"), (entry) => entry.note || "—", t("factory-loading.optionalNote")),
      className: "text-muted-foreground",
    },
    {
      ...column(
        "details",
        t("factory-loading.details"),
        (entry) => entry.details || "—",
        t("factory-loading.typeAnything")
      ),
      className: "text-muted-foreground",
    },
    {
      id: "actions",
      header: "",
      label: t("factory-loading.actions"),
      width: "10rem",
      phone: "actions",
      cell: (row) => {
        const entry = typed(row);
        if (entry) return <DraftButtons t={t} entry={entry} />;
        return row.kind === "entry" && actions(row.entry);
      },
    },
  ];
}

function DraftField({
  field,
  label,
  draft,
  isNew,
  placeholder,
  testId,
}: {
  field: ScheduleField;
  label: string;
  draft: ScheduleDraft;
  isNew: boolean;
  placeholder?: string;
  testId: string;
}) {
  const { value, onChange } = draft[field];
  const shared = {
    value,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    onKeyDown: draft.onKeyDown,
    className: "h-7 text-xs",
    "aria-label": label,
    "data-testid": testId,
  };
  if (field === "count") return <NumericInput {...shared} min="0" placeholder={isNew ? "0" : undefined} />;
  return (
    <Input
      {...shared}
      type={field === "date" ? "date" : undefined}
      autoFocus={isNew && field === "date"}
      placeholder={placeholder}
    />
  );
}

function DraftButtons({
  t,
  entry: { draft, prefix, suffix },
}: {
  t: typeof factoryLoadingText;
  entry: { draft: ScheduleDraft; prefix: string; suffix: string };
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        aria-label={t("factory-loading.save")}
        size="icon"
        variant="ghost"
        onClick={draft.onSave}
        disabled={draft.saveDisabled}
        data-testid={`button-${prefix}-save${suffix}`}
      >
        <Check className="h-3.5 w-3.5 text-success-soft-foreground" />
      </Button>
      <Button
        aria-label={t("factory-loading.cancel")}
        size="icon"
        variant="ghost"
        onClick={draft.onCancel}
        data-testid={`button-${prefix}-cancel${suffix}`}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
