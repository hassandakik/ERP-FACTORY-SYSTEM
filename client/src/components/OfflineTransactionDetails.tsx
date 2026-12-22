import { liveQuery } from "dexie";
import { useCallback, useLayoutEffect, useState } from "react";
import { assertBrowserTransactionInput } from "@shared/browserTransactionInput";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api/endpoints";
import type { BrowserOperationRecord } from "@/lib/db";
import {
  browserOperationEditable,
  editBrowserOperation,
  getBrowserOperation,
  isLegacyBrowserOperation,
  openBrowserOperation,
  type BrowserActor,
} from "@/lib/offline/browserOutbox";
import { sameBrowserOperation } from "@/lib/offline/browserOperationStore";
import { prepareBrowserWrite, verifiedBrowserActor } from "@/lib/offline/browserTransactionScope";
import { getOfflineReadGrant, isVerifiedOfflineReadVaultUnlocked } from "@/lib/offline/offlineReadCache";
import { isSameOfflineReadActor, isUnlockableVaultGrant } from "@/lib/offline/offlineReadScopeChecks";
import { queryClient } from "@/lib/queryClient";
import { offlineError } from "@/lib/offline/offlineError";
import { type Fields, tr, ReviewFields } from "./OfflineReviewFields";

type Props = {
  actor: BrowserActor;
  record: BrowserOperationRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
};

export function OfflineTransactionDetails(props: Props) {
  const { actor, record } = props;
  if (!isSameOfflineReadActor(record, actor) || record.state === "discarded" || isLegacyBrowserOperation(record)) {
    return null;
  }
  // Remount on any change of owner or revision, even during a pending decrypt.
  const key = JSON.stringify([actor.companyId, actor.userId, record.id, record.iv, record.updatedAt, record.state]);
  return <ReviewButton key={key} {...props} />;
}

function ReviewButton(props: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={props.busy && !open}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="offline-review"
      >
        {open ? tr("Close details", "Fermer", "إغلاق التفاصيل") : tr("Review", "Vérifier", "مراجعة")}
      </Button>
      {open && <Review {...props} close={close} />}
    </div>
  );
}

type ReviewState = { data: Fields; check: () => void; changed: boolean };

function endsReviewSession(event: StorageEvent) {
  return (
    !event.key ||
    ["erp_offline_logout_broadcast", "erp:permissions-revalidate", "selectedCompanyId"].includes(event.key)
  );
}

function unlockToReviewMessage() {
  return tr(
    "Unlock this company and check access to review this entry.",
    "Déverrouillez cette société et vérifiez vos droits.",
    "افتح بيانات هذه الشركة وتحقق من صلاحياتك."
  );
}

/** Decrypts the entry once and closes the review on any change of owner, scope or revision. */
function useReviewSession(owner: BrowserActor, expected: BrowserOperationRecord, close: () => void) {
  const [review, setReview] = useState<ReviewState | null>(null);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    let active = true;
    let guard: (() => void) | undefined;
    const hide = () => {
      if (active) close();
      active = false;
    };
    const check = () => {
      const user = queryClient.getQueryData([API.auth.me.path]);
      if (
        !active ||
        document.hidden ||
        !isSameOfflineReadActor(verifiedBrowserActor(user), owner) ||
        !isVerifiedOfflineReadVaultUnlocked(owner)
      )
        throw offlineError("OFFLINE_SCOPE_MISMATCH");
      guard?.();
    };
    const verify = () => {
      if (active && guard) {
        try {
          check();
        } catch {
          hide();
        }
      }
    };
    const storage = (event: StorageEvent) => {
      if (endsReviewSession(event)) hide();
    };
    const events = ["erp:offline-vault-state-changed", "erp:offline-cold-start-changed", "pagehide"];
    for (const event of events) window.addEventListener(event, hide);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", hide);
    const timer = window.setInterval(verify, 500);
    const unsubscribe = queryClient.getQueryCache().subscribe(verify);
    const observe = () => Promise.all([getBrowserOperation(owner, expected.id), getOfflineReadGrant(owner)]);
    const subscription = liveQuery(observe).subscribe({
      next: ([row, grant]) => {
        if (active && (!row || !sameBrowserOperation(row, expected) || !isUnlockableVaultGrant(grant))) hide();
      },
      error: hide,
    });
    void (async () => {
      try {
        check();
        const data = await openBrowserOperation(owner, expected, { forDelivery: true });
        check();
        guard = await prepareBrowserWrite(owner, expected.kind, data);
        const current = await getBrowserOperation(owner, expected.id);
        check();
        if (!current || !sameBrowserOperation(current, expected)) return hide();
        setReview({ data, check, changed: false });
      } catch {
        if (active) setError(unlockToReviewMessage());
      }
    })();
    return () => {
      active = false;
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, hide);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("storage", storage);
      unsubscribe();
      subscription.unsubscribe();
    };
  }, [owner, expected, close]);
  return { review, setReview, error, setError };
}

function Review({ actor, record, busy, act, close }: Props & { close: () => void }) {
  const [expected] = useState(() => ({ ...record }));
  const [owner] = useState(() => ({ ...actor }));
  useLayoutEffect(() => {
    if (!sameBrowserOperation(record, expected)) close();
  }, [record, expected, close]);
  const { review, setReview, error, setError } = useReviewSession(owner, expected, close);

  if (!review)
    return (
      <p role="status" className="text-xs">
        {error || "…"}
      </p>
    );
  const { data, check } = review;
  const editable = browserOperationEditable(expected);
  const change = (next: Fields) => {
    try {
      check();
    } catch {
      close();
      return;
    }
    setError("");
    setReview({ data: next, check, changed: true });
  };
  const save = async () => {
    if (busy || !editable || !review.changed) return;
    try {
      check();
      assertBrowserTransactionInput(expected.kind, data, owner.companyId);
      await act(async () => {
        check();
        const guard = await prepareBrowserWrite(owner, expected.kind, data);
        await editBrowserOperation(
          owner,
          expected.id,
          data,
          () => {
            check();
            guard();
          },
          expected
        );
        close();
        window.dispatchEvent(new Event("erp:browser-sync-changed"));
      });
    } catch (cause) {
      if (cause instanceof Error && cause.message === "OFFLINE_BROWSER_INPUT_INVALID") {
        setError(
          tr(
            "Check the values and decimal places.",
            "Vérifiez les valeurs et les décimales.",
            "تحقق من القيم والمنازل العشرية."
          )
        );
      } else {
        setReview(null);
        setError(
          tr(
            "Changes were not confirmed. Reopen the entry.",
            "Vérifiez à nouveau cette opération.",
            "لم يتم تأكيد التعديلات. افتح العملية مجدداً."
          )
        );
      }
    }
  };
  return (
    <div className="space-y-2 rounded-md border p-2 text-xs" data-testid="offline-review-details">
      <ReviewFields data={data} kind={expected.kind} editable={editable} busy={busy} change={change} />
      {error && <p role="alert">{error}</p>}
      {editable && (
        <Button
          type="button"
          size="sm"
          disabled={busy || !review.changed}
          onClick={() => void save()}
          data-testid="offline-review-save"
        >
          {tr("Save for sync", "Enregistrer pour synchroniser", "حفظ للمزامنة")}
        </Button>
      )}
    </div>
  );
}
