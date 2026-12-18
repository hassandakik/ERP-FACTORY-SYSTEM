import { queryClient } from "../queryClientGetQueryFn";
import { API } from "@/lib/api/endpoints";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { captureOfflineWriteForSignedInUser } from "./browserCapture";
import { isKnownOffline } from "./connectivityState";
import { OFFLINE_MODE_ENABLED } from "../featureFlags";
import { listBrowserOperations, UNSYNCED_STATES, ATTENTION_STATES } from "./browserOutbox";
import type { BrowserFactoryScanInput } from "@shared/browserTransactionInput";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";

export function queueFactoryBrowserScan(input: BrowserFactoryScanInput): Promise<never> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  if (!OFFLINE_MODE_ENABLED || !isKnownOffline() || scope.companyId !== input.companyId) {
    return Promise.reject(new Error("The prepared factory company or connection changed."));
  }
  return captureOfflineWriteForSignedInUser(
    queryClient.getQueryData([API.auth.me.path]),
    "POST",
    OFFLINE_API.queue.factoryScan,
    input
  );
}

/** Do not let a paused closing mutation overtake this user's own local scan
 * queue. Other devices remain subject to the live route's own checks. */
export async function assertFactoryScansConfirmed(): Promise<void> {
  if (isKnownOffline()) throw new Error("Reconnect and synchronize truck scans before dispatching.");
  const scope = captureCompanyReadSnapshot();
  const user = queryClient.getQueryData<{ id?: string | number }>([API.auth.me.path]);
  if (!scope.companyId || !user?.id) throw new Error("Verify your company and sign-in before dispatching.");
  const rows = await listBrowserOperations({ companyId: scope.companyId, userId: String(user.id) }, [
    ...UNSYNCED_STATES,
    ...ATTENTION_STATES,
  ]);
  assertCompanyReadSnapshot(scope);
  if (rows.some((row) => row.kind === "factory.request.v1"))
    throw new Error("Synchronize or resolve the pending Factory scans in Offline mode before dispatching.");
}
