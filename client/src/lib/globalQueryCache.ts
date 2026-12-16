// Extracted from ./queryClientGetQueryFn.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { QueryCache } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { createQueryErrorSurface } from "./queryErrorSurface";

/* ── Session-expiry redirect ─────────────────────────────────────────────── */
// Single-fire: only after /api/auth/me confirms the session is truly gone do
// we redirect to /login. This prevents false logouts caused by business
// endpoints that legitimately return 401 (permission-based, POS-gated, etc.)
// while the user's session is still perfectly valid.
export let _sessionExpiredHandled = false;

export function setSessionExpiredHandled(value: boolean) {
  _sessionExpiredHandled = value;
}

const queryErrorSurface = createQueryErrorSurface({
  notify: ({ title, description }) => toast({ title, description, variant: "destructive" }),
  isSuppressed: () => _sessionExpiredHandled,
});

export const globalQueryCache = new QueryCache({
  onError: (error: ClientErrorLike, query) => {
    // NOTE: 401 handling is intentionally NOT here. The global fetch interceptor
    // is the single source of session-expiry detection; it verifies /api/auth/me
    // before redirecting. Handling 401 here too would bypass that check and cause
    // false logouts on business endpoints that return 401 for non-session reasons.
    if (error?.name !== "AbortError") {
      queryErrorSurface.report(error, query);
      return;
    }
    // A confirmed expired session intentionally cancels active queries. Do not
    // convert those cancellations back into refetches while the login redirect
    // is in progress.
    if (_sessionExpiredHandled) return;
    // Swallow — schedule a transparent recovery refetch if the component is still mounted
    const observerCount = query.getObserversCount();
    setTimeout(() => {
      if (observerCount > 0 && query.state.status === "error") {
        void query.fetch();
      }
    }, 50);
  },
});
