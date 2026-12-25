import { browserText } from "@/lib/offline/browserTransactionMessages";
import { confirmAction } from "@/components/ConfirmHost";
import { useRef, useState, useEffect } from "react";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import {
  saveBrowserReviewDraft,
  openBrowserReviewDraft,
  discardBrowserReviewDraft,
  type ReviewDraftKind,
  type ReviewDraftRef,
} from "@/lib/offline/browserReviewDrafts";
import type { ReviewDraftControls } from "./OfflineReviewDraftControls";
import { offlineError } from "@/lib/offline/offlineError";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

type Toast = (value: { title: string; description?: string; variant?: "destructive" | "default" }) => void;

type DraftOptions<T> = {
  kind: ReviewDraftKind;
  target: string;
  enabled: boolean;
  canSave: boolean;
  snapshot: () => T;
  parse: (value: unknown) => T;
  restore: (value: T) => void;
  toast: Toast;
};
type DraftControls = ReviewDraftControls & {
  currentDraft: () => ReviewDraftRef | null;
  forgetCurrentDraft: () => void;
  clearAfterPosting: () => Promise<void>;
};

/** Form-specific adapter. Only explicit user actions save or restore. */
export function useOfflineReviewDraft<T>(options: DraftOptions<T>): DraftControls {
  const { t } = useModuleTranslation(shellCatalog);
  const { kind, target, canSave, snapshot, parse, restore, toast } = options;
  const { busy, key, last, available, run, currentDraft, clearAfterPosting } = useDraftScope(options);
  return {
    available,
    busy,
    canSave,
    currentDraft,
    forgetCurrentDraft: () => {
      if (last.current?.key === key) last.current = null;
    },
    save: () =>
      run(async (guard) => {
        if (
          !canSave ||
          !(await confirmAction({
            title: browserText("saveDraft"),
          }))
        )
          return;
        guard();
        const ref = await saveBrowserReviewDraft(kind, target, parse(snapshot()));
        guard();
        last.current = { key, ref };
        toast({ title: t("shell.draftSavedDevice"), description: t("shell.notPostedRestore") });
      }),
    restore: () =>
      run(async (guard) => {
        if (!(await confirmAction({ title: browserText("restoreDraft") }))) return;
        guard();
        const draft = await openBrowserReviewDraft(kind, target);
        guard();
        if (!draft) {
          toast({ title: t("shell.noSavedDraftForm") });
          return;
        }
        const value = parse(draft.value);
        draft.guard();
        guard();
        restore(value);
        last.current = { key, ref: draft.ref };
        toast({ title: t("shell.draftRestored"), description: t("shell.notPostedReview") });
      }),
    discard: () =>
      run(async (guard) => {
        guard();
        const draft = await openBrowserReviewDraft(kind, target);
        guard();
        if (!draft) {
          toast({ title: t("shell.noSavedDraftForm") });
          return;
        }
        if (
          !(await confirmAction({
            title: browserText("discardDraft"),
          }))
        )
          return;
        draft.guard();
        guard();
        const removed = await discardBrowserReviewDraft(kind, target, draft.ref);
        guard();
        last.current = null;
        toast({ title: removed ? t("shell.draftDiscarded") : t("shell.draftChangedAnother") });
      }),
    clearAfterPosting,
  };
}

function useDraftScope<T>({ kind, target, enabled, toast }: DraftOptions<T>) {
  const { t } = useModuleTranslation(shellCatalog);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const key = JSON.stringify([
    kind,
    target,
    captureCompanyReadSnapshot().companyId,
    getVerifiedOfflineReadScope()?.userId ?? null,
  ]);
  const active = useRef(enabled);
  active.current = enabled;
  const identity = useRef(key);
  identity.current = key;
  const last = useRef<{ key: string; ref: ReviewDraftRef } | null>(null);
  useEffect(() => {
    identity.current = key;
    return () => {
      identity.current = "";
    };
  }, [key]);
  const available = OFFLINE_MODE_ENABLED && enabled;
  const run = (work: (guard: () => void) => Promise<void>) => {
    if (!available || inFlight.current) return;
    const scope = captureCompanyReadSnapshot();
    const guard = () => {
      assertCompanyReadSnapshot(scope);
      if (identity.current !== key || !active.current) throw offlineError("OFFLINE_SCOPE_MISMATCH");
    };
    inFlight.current = true;
    setBusy(true);
    void work(guard)
      .catch((error: unknown) => {
        if (identity.current === key)
          toast({
            title: t("shell.draftNotChanged"),
            description: error instanceof Error ? error.message : t("shell.unableAccessSaved"),
            variant: "destructive",
          });
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(false);
      });
  };
  const currentDraft = () => (last.current?.key === key ? last.current.ref : null);
  return {
    busy,
    key,
    last,
    available,
    run,
    currentDraft,
    clearAfterPosting: async () => {
      const expected = currentDraft();
      if (!available || !expected) return;
      try {
        await discardBrowserReviewDraft(kind, target, expected);
      } catch {
        /* Keep recoverable draft when scope or storage changed. */
      }
      if (identity.current === key) last.current = null;
    },
  };
}
