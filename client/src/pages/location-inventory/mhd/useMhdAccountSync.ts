import { useCallback, useEffect, useState } from "react";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";
import { syncAccount, panelChanged } from "./mhdAccountSync";
import { listDrafts, type Draft } from "./mhdDraftStorage";

/** Keeps this browser's saved drafts in step with the user's account; `onList` gets the list after each sync. */
export function useMhdAccountSync(scope: string, onList: (list: Draft[]) => void) {
  const [syncStatus, setSyncStatus] = useState("");
  const refresh = useCallback(() => {
    setSyncStatus(locationInventoryText("location-inventory.syncingAccount"));
    void syncAccount(scope)
      .then(() => {
        onList(listDrafts(scope));
        setSyncStatus(locationInventoryText("location-inventory.accountSynced"));
      })
      .catch(() => setSyncStatus(locationInventoryText("location-inventory.syncRetry")));
  }, [scope, onList]);
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener(panelChanged, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(panelChanged, refresh);
    };
  }, [refresh]);
  return { syncStatus, refresh };
}
