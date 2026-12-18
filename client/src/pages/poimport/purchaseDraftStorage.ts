// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { draftStorageKey, type POImportDraft } from "./poImportShared";

import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
export function readPurchaseDraft(companyId: number) {
  // Never restore old, unscoped plaintext previews when secure offline mode is on.
  if (!OFFLINE_MODE_ENABLED)
    try {
      const saved = window.sessionStorage.getItem(draftStorageKey(companyId));
      if (saved) {
        const draft = JSON.parse(saved) as POImportDraft;
        if (draft.preview && Array.isArray(draft.preview.preview)) {
          return draft;
        }
      }
    } catch {
      // Storage can be unavailable (private browsing or quota); regular
      // in-memory imports still work.
    }
  return null;
}
export function storePurchaseDraft(companyId: number, draft: POImportDraft) {
  try {
    window.sessionStorage.setItem(draftStorageKey(companyId), JSON.stringify(draft));
  } catch {
    // Browser storage is optional; the active preview remains intact.
  }
}
