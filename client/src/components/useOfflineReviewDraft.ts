import { useRef, useState, useEffect, type MutableRefObject } from "react";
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
import { confirmAction } from "@/components/ConfirmHost";

type Toast = (value: { title: string; description?: string; variant?: "destructive" | "default" }) => void;

type DraftContext<T> = {
  kind: ReviewDraftKind;
  target: string;
  canSave: boolean;
  snapshot: () => T;
  parse: (value: unknown) => T;
  restore: (value: T) => void;
  toast: Toast;
  key: string;
  last: MutableRefObject<{ key: string; ref: ReviewDraftRef } | null>;
};

async function saveDraft<T>(context: DraftContext<T>, guard: () => void) {
  const { kind, target, canSave, snapshot, parse, toast, key, last } = context;
  if (
    !canSave ||
    !(await confirmAction({
      title: "Save these inputs as an offline draft, replacing the previous draft for this form?",
    }))
  )
    return;
  guard();
  const ref = await saveBrowserReviewDraft(kind, target, parse(snapshot()));
  guard();
  last.current = { key, ref };
  toast({
    title: "Draft saved on device",
    description: "Not posted. Restore and submit online after reviewing.",
  });
}

async function restoreDraft<T>(context: DraftContext<T>, guard: () => void) {
  const { kind, target, parse, restore, toast, key, last } = context;
  if (!(await confirmAction({ title: "Replace the current form inputs with the saved draft?" }))) return;
  const draft = await openBrowserReviewDraft(kind, target);
  guard();
  if (!draft) {
    toast({ title: "No saved draft for this form" });
    return;
  }
  const value = parse(draft.value);
  draft.guard();
  guard();
  restore(value);
  last.current = { key, ref: draft.ref };
  toast({ title: "Draft restored", description: "Not posted. Review and validate the current data online." });
}

async function discardDraft<T>(context: DraftContext<T>, guard: () => void) {
  const { kind, target, toast, last } = context;
  const draft = await openBrowserReviewDraft(kind, target);
  guard();
  if (!draft) {
    toast({ title: "No saved draft for this form" });
    return;
  }
  if (
    !(await confirmAction({
      title: "Discard this device's saved draft? This will not change any posted record.",
      tone: "destructive",
    }))
  )
    return;
  draft.guard();
  guard();
  const removed = await discardBrowserReviewDraft(kind, target, draft.ref);
  guard();
  last.current = null;
  toast({ title: removed ? "Draft discarded" : "Draft changed in another tab; restore it again" });
}

/** The draft's company/user scope key, with refs that let async work detect a scope change. */
function useDraftIdentity(kind: ReviewDraftKind, target: string, enabled: boolean) {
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
  useEffect(() => {
    identity.current = key;
    return () => {
      identity.current = "";
    };
  }, [key]);
  return { key, active, identity };
}

/** Form-specific adapter. Only explicit user actions save or restore. */
export function useOfflineReviewDraft<T>(options: {
  kind: ReviewDraftKind;
  target: string;
  enabled: boolean;
  canSave: boolean;
  snapshot: () => T;
  parse: (value: unknown) => T;
  restore: (value: T) => void;
  toast: Toast;
}): ReviewDraftControls & {
  currentDraft: () => ReviewDraftRef | null;
  forgetCurrentDraft: () => void;
  clearAfterPosting: () => Promise<void>;
} {
  const { kind, target, enabled, canSave, snapshot, parse, restore, toast } = options;
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const { key, active, identity } = useDraftIdentity(kind, target, enabled);
  const last = useRef<{ key: string; ref: ReviewDraftRef } | null>(null);
  const available = OFFLINE_MODE_ENABLED && enabled;
  const run = (work: (guard: () => void) => Promise<void>) => {
    if (!available || inFlight.current) return;
    const scope = captureCompanyReadSnapshot();
    const guard = () => {
      assertCompanyReadSnapshot(scope);
      if (identity.current !== key || !active.current) throw new Error("OFFLINE_SCOPE_MISMATCH");
    };
    inFlight.current = true;
    setBusy(true);
    void work(guard)
      .catch((error: unknown) => {
        if (identity.current === key)
          toast({
            title: "Draft not changed",
            description: error instanceof Error ? error.message : "Unable to access the saved draft.",
            variant: "destructive",
          });
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(false);
      });
  };
  const currentDraft = () => (last.current?.key === key ? last.current.ref : null);
  const context: DraftContext<T> = { kind, target, canSave, snapshot, parse, restore, toast, key, last };
  return {
    available,
    busy,
    canSave,
    currentDraft,
    forgetCurrentDraft: () => {
      if (last.current?.key === key) last.current = null;
    },
    save: () => run((guard) => saveDraft(context, guard)),
    restore: () => run((guard) => restoreDraft(context, guard)),
    discard: () => run((guard) => discardDraft(context, guard)),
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
