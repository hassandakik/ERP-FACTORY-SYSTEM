import { ErrorText } from "@/components/error-help/ErrorText";
import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { Pencil, Check, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { ProductionResponse } from "../factoryProductionTargetsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type Props = {
  companyId?: number;
  day: string;
  personIds: number[];
  name: string;
  value: string;
  locked: boolean;
};

export function DailyProductionNote({ companyId, day, personIds, name, value, locked }: Props) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [draft, setDraft] = useState<string>();
  const [editing, setEditing] = useState(false);
  const close = () => {
    setDraft(undefined);
    setEditing(false);
  };
  const save = useSaveDailyNote({ companyId, day, personIds, name }, close);

  if (locked || !editing)
    return (
      <NoteDisplay
        {...{ locked, companyId, name, value }}
        edit={() => {
          setDraft(value);
          setEditing(true);
        }}
      />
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
          aria-label={t("factory-production.notesForOn", { name: String(name), day: String(day) })}
          dir="auto"
          rows={2}
          maxLength={4000}
          placeholder={t("factory-production.addNote2")}
          className="block min-w-0 flex-1 resize-y rounded-md border border-input bg-background px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring"
          value={draft ?? value}
          readOnly={save.isPending || !companyId}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !save.isPending) {
              event.stopPropagation();
              close();
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              finish();
            }
          }}
        />
        <NoteActions pending={save.isPending} disabled={!companyId} close={close} finish={finish} />
      </div>
      {save.isPending && (
        <span className="text-xs" role="status">
          {t("factory-production.saving")}
        </span>
      )}
      {save.isError && (
        <ErrorText as="span" className="text-xs text-destructive" role="alert">
          {t("factory-production.notSavedTryAgain")}
        </ErrorText>
      )}
    </div>
  );
}

function NoteDisplay({
  locked,
  companyId,
  name,
  value,
  edit,
}: Pick<Props, "locked" | "companyId" | "name" | "value"> & { edit: () => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  if (locked)
    return (
      <div dir="auto" className="whitespace-pre-wrap break-words text-sm">
        {value || "—"}
      </div>
    );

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
        aria-label={t("factory-production.editNotesFor", { name: String(name) })}
        title={value ? t("factory-production.editNote") : t("factory-production.addNote")}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => {
          edit();
        }}
      >
        <Pencil className="h-4 w-4" />
      </button>
    </div>
  );
}
function useSaveDailyNote(
  { companyId, day, personIds, name }: Pick<Props, "companyId" | "day" | "personIds" | "name">,
  close: () => void
) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const client = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: async (notes: string) => {
      await factoryApiRequest("POST", API.factory.staffTrackingBulk.path, {
        page: "production",
        periodType: "daily",
        periodStart: day,
        periodEnd: day,
        notesOnly: true,
        records: personIds.map((personId) => ({ personType: "worker", personId, notes })),
      });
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
      close();
    },
    onError: () => {
      toast({ title: t("factory-production.noteNotSaved"), description: `${name} · ${day}`, variant: "destructive" });
    },
  });
}

function NoteActions({
  pending,
  disabled,
  close,
  finish,
}: {
  pending: boolean;
  disabled: boolean;
  close: () => void;
  finish: () => void;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      {" "}
      <button
        type="button"
        aria-label={t("factory-production.saveNote")}
        title={t("factory-production.saveNote")}
        disabled={pending || disabled}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted"
        onClick={finish}
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={t("factory-production.cancelNoteEdit")}
        title={t("factory-production.cancel")}
        disabled={pending}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted"
        onClick={close}
      >
        <X className="h-4 w-4" />
      </button>
    </>
  );
}
