import { Button } from "@/components/ui/button";

export interface ReviewDraftControls {
  available: boolean;
  busy: boolean;
  save: () => void;
  restore: () => void;
  discard: () => void;
  canSave?: boolean;
}

/** Deliberately separate from the sync queue and any posted status. */
export function OfflineReviewDraftControls({ available, busy, save, restore, discard, canSave = true, disabled = false }:
  ReviewDraftControls & { disabled?: boolean }) {
  if (!available) return null;
  return <section className="rounded-md border p-3 space-y-2" aria-label="Offline review draft">
    <p className="text-sm font-medium">Offline review draft</p>
    <p className="text-xs text-muted-foreground">
      Keep the form on this device. This draft does not post or sync automatically. Restore it and review live data before submitting online.
    </p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={save} disabled={busy || disabled || !canSave}>Save offline draft</Button>
      <Button type="button" size="sm" variant="outline" onClick={restore} disabled={busy || disabled}>Restore draft</Button>
      <Button type="button" size="sm" variant="outline" onClick={discard} disabled={busy || disabled}>Discard draft</Button>
    </div>
  </section>;
}
