import { useState, type ReactNode } from "react";
import { Pencil, Check, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { ProductionResponse } from "../factoryProductionTargetsModel";

type Props = {
  companyId?: number;
  day: string;
  personIds: number[];
  name: string;
  value: string;
  locked: boolean;
};

export function DailyProductionNote({ companyId, day, personIds, name, value, locked }: Props) {
  const [draft, setDraft] = useState<string>();
  const [editing, setEditing] = useState(false);
  const client = useQueryClient();
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: async (notes: string) => {
      const response = await factoryApiRequest("POST", API.factory.staffTrackingBulk.path, {
        page: "production",
        periodType: "daily",
        periodStart: day,
        periodEnd: day,
        notesOnly: true,
        records: personIds.map((personId) => ({ personType: "worker", personId, notes })),
      });
      if (!response.ok) throw new Error("Could not save note");
    },
    onSuccess: async (_, notes) => {
      const queryKey = companyQueryKey(API.factory.staffTracking.path, companyId, "production", "daily", day, day);
      await client.cancelQueries({ queryKey });
      client.setQueryData<ProductionResponse>(
        queryKey,
        (data) =>
          data && {
            ...data,
            rows: data.rows.map((row) => (personIds.includes(row.personId) ? { ...row, notes } : row)),
          }
      );
      setDraft(undefined);
      setEditing(false);
    },
    onError: () => {
      toast({ title: "Note not saved", description: `${name} · ${day}`, variant: "destructive" });
    },
  });

  if (locked)
    return (
      <div dir="auto" className="whitespace-pre-wrap break-words text-sm">
        {value || "—"}
      </div>
    );

  if (!editing)
    return (
      <SavedNote
        value={value}
        name={name}
        disabled={!companyId}
        onEdit={() => {
          setDraft(value);
          setEditing(true);
        }}
      />
    );

  const close = () => {
    setDraft(undefined);
    setEditing(false);
  };
  return (
    <NoteEditor
      label={`Notes for ${name} on ${day}`}
      draft={draft ?? value}
      companySelected={Boolean(companyId)}
      saving={save.isPending}
      failed={save.isError}
      onChange={setDraft}
      onCancel={close}
      onSave={() => {
        if (save.isPending) return;
        if (draft !== undefined && draft !== value) save.mutate(draft);
        else close();
      }}
    />
  );
}

type NoteEditorProps = {
  label: string;
  draft: string;
  companySelected: boolean;
  saving: boolean;
  failed: boolean;
  onChange: (notes: string) => void;
  onCancel: () => void;
  onSave: () => void;
};

function NoteEditor(props: NoteEditorProps) {
  const { label, draft, companySelected, saving, failed, onChange, onCancel, onSave } = props;
  return (
    <div>
      <div className="flex items-start gap-1">
        <textarea
          autoFocus
          aria-label={label}
          dir="auto"
          rows={2}
          maxLength={4000}
          placeholder="Add note…"
          className="block min-w-0 flex-1 resize-y rounded-md border border-input bg-background px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring"
          value={draft}
          readOnly={saving || !companySelected}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !saving) {
              event.stopPropagation();
              onCancel();
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onSave();
            }
          }}
        />
        <NoteButton label="Save note" title="Save note" disabled={saving || !companySelected} onClick={onSave}>
          <Check className="h-4 w-4" />
        </NoteButton>
        <NoteButton label="Cancel note edit" title="Cancel" disabled={saving} onClick={onCancel}>
          <X className="h-4 w-4" />
        </NoteButton>
      </div>
      <NoteSaveState saving={saving} failed={failed} />
    </div>
  );
}

function NoteSaveState({ saving, failed }: { saving: boolean; failed: boolean }) {
  return (
    <>
      {saving && (
        <span className="text-xs" role="status">
          Saving…
        </span>
      )}
      {failed && (
        <span className="text-xs text-destructive" role="alert">
          Not saved · try again
        </span>
      )}
    </>
  );
}

function NoteButton({
  label,
  title,
  disabled,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      disabled={disabled}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function SavedNote({
  value,
  name,
  disabled,
  onEdit,
}: {
  value: string;
  name: string;
  disabled: boolean;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {value && (
        <div dir="auto" className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
          {value}
        </div>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-label={`Edit notes for ${name}`}
        title={value ? "Edit note" : "Add note"}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onEdit}
      >
        <Pencil className="h-4 w-4" />
      </button>
    </div>
  );
}
