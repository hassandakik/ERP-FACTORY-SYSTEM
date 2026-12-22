import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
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
  const client = useQueryClient();
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: async (notes: string) => {
      const response = await factoryApiRequest("POST", "/api/factory/staff-tracking/bulk", {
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
      const queryKey = companyQueryKey("/api/factory/staff-tracking", companyId, "production", "daily", day, day);
      await client.cancelQueries({ queryKey });
      client.setQueryData<ProductionResponse>(queryKey, (data) =>
        data && { ...data, rows: data.rows.map((row) => personIds.includes(row.personId) ? { ...row, notes } : row) }
      );
      setDraft(undefined);
    },
    onError: () => {
      toast({ title: "Note not saved", description: `${name} · ${day}`, variant: "destructive" });
    },
  });

  if (locked) return <div dir="auto" className="whitespace-pre-wrap break-words text-sm">{value || "—"}</div>;

  return (
    <div>
      <textarea
        aria-label={`Notes for ${name} on ${day}`}
        dir="auto"
        rows={1}
        maxLength={4000}
        placeholder="Add note…"
        className="block w-full resize-y rounded-md border border-input bg-background px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring"
        value={draft ?? value}
        readOnly={save.isPending || !companyId}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== undefined && draft !== value && !save.isPending) save.mutate(draft);
          else if (draft === value) setDraft(undefined);
        }}
      />
      {save.isPending && <span className="text-xs" role="status">Saving…</span>}
      {save.isError && draft !== undefined && (
        <button type="button" className="text-xs text-destructive underline" onClick={() => save.mutate(draft)}>
          Not saved · Retry
        </button>
      )}
    </div>
  );
}
