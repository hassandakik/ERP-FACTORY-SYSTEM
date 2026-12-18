import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export interface ReviewDraftControls {
  available: boolean;
  busy: boolean;
  save: () => void;
  restore: () => void;
  discard: () => void;
  canSave?: boolean;
}

/** Deliberately separate from the sync queue and any posted status. */
export function OfflineReviewDraftControls({
  available,
  busy,
  save,
  restore,
  discard,
  canSave = true,
  disabled = false,
}: ReviewDraftControls & { disabled?: boolean }) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);

  if (!available) return null;
  return (
    <section
      className="rounded-md border p-3 space-y-2"
      aria-label={t("offline-workspace.offlineReviewDraftControls.offlineReviewDraft")}
    >
      <p className="text-sm font-medium">{t("offline-workspace.offlineReviewDraftControls.offlineReviewDraft")}</p>
      <p className="text-xs text-muted-foreground">{t("offline-workspace.offlineReviewDraftControls.keepTheFormOnThisDevice")}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={save} disabled={busy || disabled || !canSave}>{t("offline-workspace.offlineReviewDraftControls.saveOfflineDraft")}</Button>
        <Button type="button" size="sm" variant="outline" onClick={restore} disabled={busy || disabled}>{t("offline-workspace.offlineReviewDraftControls.restoreDraft")}</Button>
        <Button type="button" size="sm" variant="outline" onClick={discard} disabled={busy || disabled}>{t("offline-workspace.offlineReviewDraftControls.discardDraft")}</Button>
      </div>
    </section>
  );
}
