import { useState } from "react";
import { Pencil, Check, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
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
      <div className="flex items-center gap-2">
        {value && (
          <div dir="auto" className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
            {value}
          </div>
        )}
        <button
          type="button"
          disabled={!companyId}
          aria-label={`Edit notes for ${name}`}
          title={value ? "Edit note" : "Add note"}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>
    );

  const finish = () => {
    if (save.isPending) return;
    if (draft !== undefined && draft !== value) save.mutate(draft);
    else {
      setDraft(undefined);
      setEditing(false);
    }
  };

  return (
    <div>
      <div className="flex items-start gap-1">
        <textarea
          autoFocus
          aria-label={`Notes for ${name} on ${day}`}
          dir="auto"
          rows={2}
          maxLength={4000}
          placeholder="Add note…"
          className="block min-w-0 flex-1 resize-y rounded-md border border-input bg-background px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring"
          value={draft ?? value}
          readOnly={save.isPending || !companyId}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !save.isPending) {
              event.stopPropagation();
              setDraft(undefined);
              setEditing(false);
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              finish();
            }
          }}
        />
        <button
          type="button"
          aria-label="Save note"
          title="Save note"
          disabled={save.isPending || !companyId}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted"
          onClick={finish}
        >
          <Check className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Cancel note edit"
          title="Cancel"
          disabled={save.isPending}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted"
          onClick={() => {
            setDraft(undefined);
            setEditing(false);
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {save.isPending && (
        <span className="text-xs" role="status">
          Saving…
        </span>
      )}
      {save.isError && (
        <span className="text-xs text-destructive" role="alert">
          Not saved · try again
        </span>
      )}
    </div>
  );
}
