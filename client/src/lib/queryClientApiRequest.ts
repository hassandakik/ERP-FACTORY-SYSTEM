// Extracted from ./queryClient.ts to keep that module under the source-size cap.
import { offlineError } from "./offline/offlineError";
import { assertPreparedCompanyMutationStillCurrent } from "./companyCacheScope";
import { getErrorDetails } from "@shared/errorUtils";
import { assertCompanyMutationSnapshot, captureCompanyMutationSnapshot } from "./companyCacheScope";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "@/lib/offlineReadFeature";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isOfflinePosCashInput, OFFLINE_POS_SALE_ROUTE } from "@shared/offlinePosCashPolicy";
import { COLD_START_READ_ONLY_CODE, coldStartReadOnlyResponse, offlineWritesBlocked } from "./offline/coldStartState";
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
import { STARTUP_API } from "@/lib/api/startupEndpoints";

/** Session writes that stay allowed while an offline cold start is read-only. */
const SIGN_IN_WRITES: readonly string[] = [
  STARTUP_API.auth.login,
  STARTUP_API.auth.twoFactorEnrollStart,
  STARTUP_API.auth.twoFactorEnrollConfirm,
  STARTUP_API.auth.twoFactorVerify,
  STARTUP_API.auth.logout,
  STARTUP_API.auth.csrfToken,
];

/**
 * Refuses a data-changing request while an offline cold start is read-only,
 * except sign-in writes, with the same 423 response a server refusal gives.
 */
async function refuseColdStartWrite(changing: boolean, url: string) {
  if (
    !(SHOW_ENCRYPTED_OFFLINE_READS || OFFLINE_POS_CASH_ENABLED) ||
    !changing ||
    !offlineWritesBlocked() ||
    SIGN_IN_WRITES.includes(url)
  )
    return;
  await throwIfResNotOk(coldStartReadOnlyResponse());
  // throwIfResNotOk always rejects a 423; never let the write continue.
  throw offlineError(COLD_START_READ_ONLY_CODE);
}

/**
 * Sends a stock transfer again when the server asked to confirm too little
 * source stock and the user agreed; any other answer comes back unchanged.
 */
async function resendConfirmedShortage(
  res: Response,
  prepared: Awaited<ReturnType<typeof prepareApiRequest>>,
  actionScope: ReturnType<typeof captureCompanyMutationSnapshot>
): Promise<Response> {
  if (res.status !== 409) return res;
  const conflict = await res
    .clone()
    .json()
    .catch(() => null);
  if (conflict?.code !== "TRANSFER_CONFIRM_SHORTAGE" || !conflict.confirmation || !conflict.shortages?.length)
    return res;
  assertCompanyMutationSnapshot(actionScope);
  const { confirmTransferShortage } = await import("./transferShortageConfirmation");
  await confirmTransferShortage(conflict.shortages);
  assertCompanyMutationSnapshot(actionScope);
  assertPreparedCompanyMutationStillCurrent(prepared.init.headers);
  const headers = new Headers(prepared.init.headers);
  headers.set("X-Transfer-Confirmation", conflict.confirmation);
  return fetch(prepared.url, { ...prepared.init, headers });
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
  await refuseColdStartWrite(changing, url);
  const actionScope = captureCompanyMutationSnapshot(method, new URL(url, "http://localhost").pathname);
  const posCashCapture = OFFLINE_POS_CASH_ENABLED && method.toUpperCase() === "POST" && url === OFFLINE_POS_SALE_ROUTE;
  if (((OFFLINE_MODE_ENABLED && changing) || posCashCapture) && isKnownOffline()) {
    assertOfflineCaptureAllowed(posCashCapture, data);
    return captureOfflineWrite(actionScope, method, url, data, _isRetry);
  }
  if (OFFLINE_MODE_ENABLED && method.toUpperCase() === "POST" && url === STARTUP_API.voucherWithEntries) {
    return submitConnectedVoucher(actionScope, data);
  }
  const prepared = await prepareApiRequest(method, url, data, timeoutMs);

  try {
    assertCompanyMutationSnapshot(actionScope);
    let res = await fetch(prepared.url, prepared.init);
    if (changing) res = await resendConfirmedShortage(res, prepared, actionScope);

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

async function captureOfflineWrite(
  actionScope: ReturnType<typeof captureCompanyMutationSnapshot>,
  method: string,
  url: string,
  data: unknown,
  isRetry: boolean
) {
  // Never convert a transport retry into a new offline transaction. Pin
  // identity before loading the module, even on a very slow connection.
  if (isRetry) throw offlineError("OFFLINE_CONNECTION_CHANGED");
  const user = queryClient.getQueryData([API.auth.me.path]);
  const { captureOfflineWriteForSignedInUser } = await import("./offline/browserCapture");
  assertCompanyMutationSnapshot(actionScope);
  if (!actionScope || queryClient.getQueryData([API.auth.me.path]) !== user) {
    throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  }
  return captureOfflineWriteForSignedInUser(user, method, url, data);
}

async function submitConnectedVoucher(actionScope: ReturnType<typeof captureCompanyMutationSnapshot>, data: unknown) {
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

function assertOfflineCaptureAllowed(posCashCapture: boolean, data: unknown) {
  if (
    OFFLINE_POS_CASH_ENABLED &&
    !OFFLINE_MODE_ENABLED &&
    (!posCashCapture ||
      !hasRolePermission(queryClient.getQueryData<{ role?: string }>([API.auth.me.path])?.role, "pos.terminal") ||
      !isOfflinePosCashInput(data, getAppDate()))
  ) {
    throw offlineError("OFFLINE_WRITE_NOT_AVAILABLE");
  }
}
