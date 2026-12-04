import { useLayoutEffect, useMemo, useRef } from "react";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";

/** A receipt and its authorization must still match when an operator accepts the prompt. */
function useSackReview(companyId: number, enabled: boolean, identity: unknown, refreshing: boolean) {
  const token = useMemo(
    () => ({ scope: captureCompanyReadSnapshot(), companyId, identity, enabled }),
    [companyId, enabled, identity]
  );
  const state = useRef<{ token: typeof token; refreshing: boolean } | null>(null);
  const waiting = useRef(new Set<() => void>());
  useLayoutEffect(() => {
    const replaced = state.current?.token !== token;
    state.current = { token, refreshing };
    if (replaced || !refreshing) {
      for (const resolve of waiting.current) resolve();
      waiting.current.clear();
    }
  }, [token, refreshing]);
  useLayoutEffect(
    () => () => {
      state.current = null;
      for (const resolve of waiting.current) resolve();
      waiting.current.clear();
    },
    []
  );

  function matches() {
    const scope = captureCompanyReadSnapshot();
    return (
      enabled &&
      state.current?.token === token &&
      !scope.transitioning &&
      scope.companyId === companyId &&
      scope.revision === token.scope.revision
    );
  }
  async function afterRefresh() {
    // The websocket invalidation from the preceding save can arrive while a
    // confirmation is open. Finish that read before judging its version/grants.
    while (matches() && state.current?.refreshing) {
      await new Promise<void>((resolve) => waiting.current.add(resolve));
    }
    return matches();
  }
  return { isCurrent: () => matches() && !state.current?.refreshing, afterRefresh };
}

export function useSackReviewGuard(companyId: number, enabled: boolean, identity: unknown) {
  return useSackReview(companyId, enabled, identity, false).isCurrent;
}

export function useSackReviewApproval(companyId: number, enabled: boolean, identity: unknown, refreshing: boolean) {
  return useSackReview(companyId, enabled, identity, refreshing).afterRefresh;
}
