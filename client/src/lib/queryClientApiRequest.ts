// Extracted from ./queryClient.ts to keep that module under the source-size cap.
import { offlineError } from "./offline/offlineError";
import { assertPreparedCompanyMutationStillCurrent } from "./companyCacheScope";
import { getErrorDetails } from "@shared/errorUtils";
import { assertCompanyMutationSnapshot, captureCompanyMutationSnapshot } from "./companyCacheScope";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "@/lib/offlineReadFeature";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isOfflinePosCashInput, OFFLINE_POS_SALE_ROUTE } from "@shared/offlinePosCashPolicy";
import { COLD_START_READ_ONLY_CODE, offlineWritesBlocked } from "./offline/coldStartState";
import { isKnownOffline } from "./offline/connectivityState";
import {
  getAppDate,
  isCsrfTokenMismatch,
  isNetworkError,
  prepareApiRequest,
  resetCsrfToken,
} from "./queryClientGetAppDate";
import { assertCreateOnlyRequestAllowed, queryClient, throwIfResNotOk } from "./queryClientGetQueryFn";
import { API } from "@/lib/api/endpoints";
import { offlineApi } from "@/lib/api/offlineEndpoints";

/** Refuses writes while the saved offline workspace is open, as the fetch-level guard does. */
function assertColdStartWriteAllowed(changing: boolean, url: string) {
  if (!(SHOW_ENCRYPTED_OFFLINE_READS || OFFLINE_POS_CASH_ENABLED) || !changing || !offlineWritesBlocked()) return;
  if ([offlineApi.authLogin, offlineApi.authLogout, offlineApi.csrfToken].some((path) => path === url)) return;
  // Same 423 contract as the fetch-level cold-start guard; the message stays the code.
  throw Object.assign(offlineError(COLD_START_READ_ONLY_CODE), { status: 423, code: COLD_START_READ_ONLY_CODE });
}

/** With only offline POS cash enabled, the one offline write is a valid POS terminal cash sale. */
function assertOfflinePosCashAllowed(posCashCapture: boolean, data: unknown) {
  if (!OFFLINE_POS_CASH_ENABLED || OFFLINE_MODE_ENABLED) return;
  const role = queryClient.getQueryData<{ role?: string }>([API.auth.me.path])?.role;
  if (posCashCapture && hasRolePermission(role, "pos.terminal") && isOfflinePosCashInput(data, getAppDate())) return;
  throw offlineError("OFFLINE_WRITE_NOT_AVAILABLE");
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
  _isRetry = false,
  timeoutMs = 300000
): Promise<Response> {
  assertCreateOnlyRequestAllowed(method, url);
  const changing = !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
  assertColdStartWriteAllowed(changing, url);
  const actionScope = captureCompanyMutationSnapshot(method, new URL(url, "http://localhost").pathname);
  const posCashCapture = OFFLINE_POS_CASH_ENABLED && method.toUpperCase() === "POST" && url === OFFLINE_POS_SALE_ROUTE;
  if (((OFFLINE_MODE_ENABLED && changing) || posCashCapture) && isKnownOffline()) {
    assertOfflinePosCashAllowed(posCashCapture, data);
    // Never convert a transport retry into a new offline transaction. Pin
    // identity before loading the module, even on a very slow connection.
    if (_isRetry) throw offlineError("OFFLINE_CONNECTION_CHANGED");
    const user = queryClient.getQueryData([API.auth.me.path]);
    const { captureOfflineWriteForSignedInUser } = await import("./offline/browserCapture");
    assertCompanyMutationSnapshot(actionScope);
    if (!actionScope || queryClient.getQueryData([API.auth.me.path]) !== user) {
      throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
    }
    return captureOfflineWriteForSignedInUser(user, method, url, data);
  }
  if (OFFLINE_MODE_ENABLED && method.toUpperCase() === "POST" && url === offlineApi.voucherWithEntries) {
    // Existing connected journal path. Never let the saved viewer enter it.
    const user = queryClient.getQueryData<{ id?: string | number }>([API.auth.me.path]);
    if (!user?.id || !actionScope?.companyId) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
    const { submitDurableVoucherWithEntries } = await import("./offline/voucherCapture");
    assertCompanyMutationSnapshot(actionScope);
    if (offlineWritesBlocked() || isKnownOffline() || queryClient.getQueryData([API.auth.me.path]) !== user)
      throw offlineError("OFFLINE_CONNECTION_CHANGED");
    return submitDurableVoucherWithEntries(
      { companyId: actionScope.companyId, userId: String(user.id) },
      data,
      getAppDate()
    );
  }
  const prepared = await prepareApiRequest(method, url, data, timeoutMs);

  try {
    assertCompanyMutationSnapshot(actionScope);
    const res = await fetch(prepared.url, prepared.init);

    clearTimeout(prepared.timeoutId);

    if (!_isRetry && (await isCsrfTokenMismatch(res))) {
      assertPreparedCompanyMutationStillCurrent(prepared.init.headers);
      assertCompanyMutationSnapshot(actionScope);
      resetCsrfToken();
      return apiRequest(method, url, data, true, timeoutMs);
    }

    await throwIfResNotOk(res);
    // Body/denial handling can yield while another tab rotates the session.
    assertCompanyMutationSnapshot(actionScope);
    return res;
  } catch (error) {
    clearTimeout(prepared.timeoutId);
    if (getErrorDetails(error).name === "AbortError" && prepared.didTimeout()) {
      throw new Error(`Request timeout after ${Math.round(timeoutMs / 1000)} seconds for ${method} ${url}`, {
        cause: error,
      });
    }
    const networkFail = getErrorDetails(error).name === "AbortError" ? true : isNetworkError(error);
    if (OFFLINE_MODE_ENABLED && networkFail) {
      // Phase 1: a generic failed request cannot be made safe by replaying its
      // raw HTTP body. Only explicitly registered operations saved BEFORE
      // transport may use the durable outbox; never fall back to localStorage.
      const rejectedWrite = Object.assign(offlineError("OFFLINE_WRITE_NOT_REGISTERED"), { cause: error });
      rejectedWrite.name = "OfflineWriteNotRegistered";
      throw rejectedWrite;
    }
    throw error;
  }
}
