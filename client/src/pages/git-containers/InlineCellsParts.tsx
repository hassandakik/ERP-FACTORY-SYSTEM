// Extracted from ./InlineCells.tsx
import { useToast } from "@/hooks/use-toast";
import { getErrorDetails } from "@shared/errorUtils";
import { trackingFieldLabel } from "./gitContainerTypes";
import { useState } from "react";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { gitTrackingPatchUrl } from "./gitTrackingPatchUrl";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

// Shared mutation hook — invalidates the full containers list on success
export function useInlinePatch(containerId: number) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (patch: Record<string, unknown>) => apiRequest("PATCH", gitTrackingPatchUrl(containerId), patch),
    onSuccess: () => invalidateApiFamily(qc, "/api/git/containers"),
    onError: (error) =>
      toast({
        title: t("git-containers.saveFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      }),
  });
}

/** Escape gives up the edit. Without this the page-wide Escape blurs the field, and leaving a field saves it. */
export function useCancelOnEscape(editing: boolean, cancel: () => void) {
  useEscapeBack(editing ? cancel : null, { priority: "layer" });
}

export function InlineTextCell({
  id,
  field,
  value,
  mono,
  width,
  uppercase,
}: {
  id: number;
  field: string;
  value: string | null | undefined;
  mono?: boolean;
  width?: string;
  uppercase?: boolean;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value ?? "");
  const mutation = useInlinePatch(id);
  useCancelOnEscape(editing, () => setEditing(false));
  function save() {
    mutation.mutate({ [field]: val || null });
    setEditing(false);
  }
  if (editing)
    return (
      <input
        type="text"
        aria-label={trackingFieldLabel(field)}
        autoFocus
        value={val}
        onChange={(e) => setVal(uppercase ? e.target.value.toUpperCase() : e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        onClick={(e) => e.stopPropagation()}
        style={{ width: width ?? "110px" }}
        className="h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-ring"
      />
    );
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setVal(value ?? "");
        setEditing(true);
      }}
      title={t("git-containers.clickEdit")}
      className={cn(
        "cursor-text text-start underline decoration-dashed underline-offset-2 decoration-muted-foreground/40",
        mono && "font-mono"
      )}
    >
      {value ? uppercase ? value.toUpperCase() : value : <span className="text-muted-foreground/50 text-xs">—</span>}
    </button>
  );
}

function getLocalDateYmd() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function InlineBoolCell({ id, field, value }: { id: number; field: string; value: boolean | null | undefined }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const mutation = useInlinePatch(id);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        const nextValue = !value;
        const patch: Record<string, unknown> = { [field]: nextValue };

        // On the tracking table, the Docs checkmark records when the docs were sent.
        // Use the user's local calendar date so the saved day matches the day they clicked it.
        if (field === "docReceived") {
          patch.docsSentDate = nextValue ? getLocalDateYmd() : null;
        }

        mutation.mutate(patch);
      }}
      disabled={mutation.isPending}
      aria-label={trackingFieldLabel(field)}
      aria-pressed={!!value}
      title={field === "docReceived" ? t("git-containers.toggleDocsSetDocs") : t("git-containers.clickToggle")}
      className="flex items-center justify-center"
    >
      {value ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground" />
      ) : (
        <XCircle className="h-3.5 w-3.5 text-destructive-soft-foreground" />
      )}
    </button>
  );
}
