import { useSaveAction } from "@/hooks/use-save-action";
/**
 * NoteCell — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState, useRef, useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Pencil, Check, X } from "lucide-react";
import { useApiBase } from "../shared";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export // ── Inline Note Cell ─────────────────────────────────────
function NoteCell({ contractId, note, testId }: { contractId: number; note: string | null; testId: string }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(note ?? "");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // View Only and Create Only roles see the note but cannot change it.
  const recordChanges = useExistingRecordChangeAccess();

  useEffect(() => {
    if (editing) {
      setValue(note ?? "");
      setTimeout(() => textareaRef.current?.focus(), 0);
    }
  }, [editing, note]);

  const save = useSaveAction({
    mutationFn: () => apiRequest("PATCH", `${apiBase}/contracts/${contractId}/note`, { notes: value }),
    invalidate: [[apiBase + "/units"]],
    success: t("property-rental.noteSaved"),
    onSaved: () => {
      setEditing(false);
    },
    errorTitle: t("property-rental.saveFailed"),
  });

  if (!recordChanges.allowed) {
    return (
      <div
        className="flex items-start gap-1 min-w-[100px] max-w-[220px]"
        title={recordChanges.reason ?? undefined}
        data-testid={`${testId}-note-display`}
      >
        {note ? (
          <span className="text-xs text-foreground leading-snug line-clamp-2 whitespace-pre-wrap">{note}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>
    );
  }
  if (editing) {
    return (
      <StopRowActivation className="flex flex-col gap-1 min-w-[160px]">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground resize-none focus:outline-hidden focus:ring-1 focus:ring-ring"
          placeholder={t("property-rental.addANote")}
          data-testid={`${testId}-note-input`}
        />
        <div className="flex gap-1">
          <Button
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => save.mutate()}
            disabled={save.isPending}
            data-testid={`${testId}-note-save`}
          >
            <Check className="h-3 w-3 me-1" />
            {save.isPending ? t("property-rental.saving") : t("property-rental.save")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => setEditing(false)}
            aria-label={t("property-rental.cancel")}
            data-testid={`${testId}-note-cancel`}
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      </StopRowActivation>
    );
  }

  return (
    <div
      className="group flex items-start gap-1 cursor-pointer min-w-[100px] max-w-[220px]"
      {...activationProps((e) => {
        e.stopPropagation();
        setEditing(true);
      })}
      data-testid={`${testId}-note-display`}
    >
      {note ? (
        <span className="text-xs text-foreground leading-snug line-clamp-2 whitespace-pre-wrap">{note}</span>
      ) : (
        <span className="text-xs text-muted-foreground italic">{t("property-rental.addNote")}</span>
      )}
      <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 touch:opacity-100 shrink-0 mt-0.5 transition-opacity" />
    </div>
  );
}

// ── Props ──────────────────────────────────────────────────
