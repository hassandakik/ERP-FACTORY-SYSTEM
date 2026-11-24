// Extracted from ./queryClient.ts
import {
  assertCompanyMutationSnapshot,
  assertPreparedCompanyMutationStillCurrent,
  captureCompanyMutationSnapshot,
} from "./companyCacheScope";
import { getErrorDetails } from "@shared/errorUtils";
import { isCsrfTokenMismatch, prepareApiRequest, resetCsrfToken } from "./queryClientGetAppDate";
import { assertCreateOnlyRequestAllowed, throwIfResNotOk } from "./queryClientGetQueryFn";

/**
 * Credential-bearing writes — manager discount approvals, password changes — use this
 * variant. It deliberately has no offline-queue fallback: the secret in `data` is never
 * written to localStorage, and an offline device fails fast with the network error the
 * operator must retry while connected.
 */
export async function apiRequestPrivileged(
  method: string,
  url: string,
  data?: unknown | undefined,
  timeoutMs = 60000,
  _isRetry = false
): Promise<Response> {
  assertCreateOnlyRequestAllowed(method, url);
  const actionScope = captureCompanyMutationSnapshot(method, new URL(url, "http://localhost").pathname);
  const prepared = await prepareApiRequest(method, url, data, timeoutMs);

  try {
    assertCompanyMutationSnapshot(actionScope);
    const res = await fetch(prepared.url, prepared.init);

    clearTimeout(prepared.timeoutId);

    // Retry once with a fresh token, as apiRequest does. Without the guard a server
    // that keeps rejecting the token turned one approval into an endless request loop.
    if (!_isRetry && (await isCsrfTokenMismatch(res))) {
      assertPreparedCompanyMutationStillCurrent(prepared.init.headers);
      assertCompanyMutationSnapshot(actionScope);
      resetCsrfToken();
      return apiRequestPrivileged(method, url, data, timeoutMs, true);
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
    throw error;
  }
}
