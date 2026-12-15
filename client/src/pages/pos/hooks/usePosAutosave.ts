import { useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";
import { upsertPosDraftSummary } from "@/api/posApi";
import type { PosAutoSaveState } from "../pos-components/posTypes";
import { draftSaveFields, draftSaveItems, draftItemFingerprint } from "../sale/posDraftDisplay";

interface PosAutosaveParams {
  autoSaveStateRef: React.MutableRefObject<PosAutoSaveState>;
  autoSaveInProgressRef: React.MutableRefObject<boolean>;
  lastSavedFingerprintRef: React.MutableRefObject<string>;
  setCurrentDraftId: (id: number | null) => void;
  setLastAutosaved: (date: Date | null) => void;
  refetchDrafts?: () => void;
  disabled?: boolean;
}

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("status" in error)) return null;
  const status = Number((error as { status?: unknown }).status);
  return Number.isInteger(status) ? status : null;
}

export function usePosAutosave({
  autoSaveStateRef,
  autoSaveInProgressRef,
  lastSavedFingerprintRef,
  setCurrentDraftId,
  setLastAutosaved,
  disabled = false,
}: PosAutosaveParams) {
  useEffect(() => {
    // View-only POS sessions may read drafts but must never create/update them.
    // Skipping the timer entirely avoids expected 403s being emitted as
    // operational security errors on Render.
    if (disabled) return;

    let sessionLost = false;
    // A rejected client write is deterministic for the same draft payload. Keep
    // that fingerprint blocked until the operator changes the draft instead of
    // hammering the same denied POST/PATCH every three seconds.
    let blockedFingerprint: string | null = null;
    let retryNotBefore = 0;
    let transientFailureCount = 0;

    const interval = setInterval(async () => {
      if (sessionLost) return;
      const s = { ...autoSaveStateRef.current };
      if (!s.activeLocation) return;
      if (autoSaveInProgressRef.current || s.saveDraftIsPending) return;
      const prepared = prepareAutoSave(s);
      if (!prepared) return;
      const { fingerprint } = prepared;
      if (fingerprint === lastSavedFingerprintRef.current || fingerprint === blockedFingerprint) return;
      if (Date.now() < retryNotBefore) return;
      autoSaveInProgressRef.current = true;
      try {
        const { data, items } = await persistAutoSave(s, s.activeLocation.id, prepared);
        if (data?.id) setCurrentDraftId(data.id);
        upsertPosDraftSummary(s.activeLocation.id, data, items);
        lastSavedFingerprintRef.current = fingerprint;
        blockedFingerprint = null;
        retryNotBefore = 0;
        transientFailureCount = 0;
        setLastAutosaved(new Date());
      } catch (err: unknown) {
        const status = errorStatus(err);
        if (status === 401) {
          sessionLost = true;
        } else if (status !== null && status >= 400 && status < 500 && ![408, 425, 429].includes(status)) {
          // Permission/validation/not-found failures will not heal on a timer.
          // Retry only after the operator changes the draft fingerprint.
          blockedFingerprint = fingerprint;
        } else {
          // Network, 5xx and explicitly retryable HTTP failures get bounded
          // exponential backoff instead of a fixed three-second retry loop.
          transientFailureCount += 1;
          retryNotBefore = Date.now() + Math.min(60_000, 5_000 * 2 ** (transientFailureCount - 1));
        }
      } finally {
        autoSaveInProgressRef.current = false;
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [disabled, autoSaveInProgressRef, autoSaveStateRef, lastSavedFingerprintRef, setCurrentDraftId, setLastAutosaved]);
}

/** A rejected currency quote does not submit or overwrite a draft. */
function prepareAutoSave(s: PosAutoSaveState) {
  const validItems = s.rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
  if (validItems.length === 0) return null;
  let fields: ReturnType<typeof draftSaveFields>;
  try {
    fields = draftSaveFields(s.draftCurrency);
  } catch {
    return null;
  }
  const fingerprint = JSON.stringify({
    ...fields,
    items: draftItemFingerprint(validItems, s.draftCurrency),
    notes: s.notes,
    isCreditSale: s.isCreditSale,
    paymentAccountType: s.paymentAccountType,
    paymentAccountId: s.paymentAccountId,
    selectedCustomerId: s.selectedCustomerId,
  });
  return { validItems, fields, fingerprint };
}

/** Partial lines are deliberately omitted by autosave. They still need a leave prompt. */
export function hasUnsavedSale(state: PosAutoSaveState, savedFingerprint: string): boolean {
  const started = state.rows.filter((row) => row.stockItemId || row.itemName || row.quantity || row.rate);
  if (!started.length && !state.notes.trim()) return false;
  const prepared = prepareAutoSave(state);
  return !prepared || started.length !== prepared.validItems.length || prepared.fingerprint !== savedFingerprint;
}

async function persistAutoSave(
  s: PosAutoSaveState,
  locationId: number,
  prepared: NonNullable<ReturnType<typeof prepareAutoSave>>
) {
  const accountId = s.isCreditSale ? s.selectedCustomerId : s.paymentAccountId;
  const draftData = {
    ...prepared.fields,
    locationId,
    paymentAccountType: s.isCreditSale ? "credit" : s.paymentAccountType,
    paymentAccountId: accountId ? parseInt(accountId) : null,
    isCreditSale: s.isCreditSale,
    notes: s.notes,
    items: draftSaveItems(prepared.validItems, s.draftCurrency),
  };
  const res = s.currentDraftId
    ? await apiRequest("PATCH", `/api/pos/drafts/${s.currentDraftId}`, draftData)
    : await apiRequest("POST", "/api/pos/drafts", draftData);
  return { data: await res.json(), items: draftData.items };
}
