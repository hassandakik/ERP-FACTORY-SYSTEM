// Extracted from ./AuthenticatedApp.tsx to keep that module under its line cap.
import { Suspense, type ReactNode, useEffect, useState } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { AppLoadingState } from "./AppLoadingState";
import { useRouteSettledMark } from "./useRouteSettledMark";

const AuthenticatedAppOverlays = lazy(() =>
  import("./AuthenticatedAppOverlays").then((module) => ({ default: module.AuthenticatedAppOverlays }))
);

// Keep optional global decoration/support dependencies out of the critical
// workspace startup path. Mount them once the browser has idle time.
function useOptionalOverlaysReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer: number | null = null;
    let idleCallback: number | null = null;
    if (typeof window.requestIdleCallback === "function") {
      idleCallback = window.requestIdleCallback(() => setReady(true), { timeout: 1200 });
    } else {
      timer = window.setTimeout(() => setReady(true), 500);
    }
    return () => {
      if (idleCallback !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleCallback);
      }
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);
  return ready;
}

// Optional overlays must never suspend the workspace or its leave dialog.
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const overlaysReady = useOptionalOverlaysReady();
  useRouteSettledMark();
  return (
    <>
      <Suspense fallback={<AppLoadingState />}>{children}</Suspense>
      {overlaysReady && (
        <Suspense fallback={null}>
          <AuthenticatedAppOverlays />
        </Suspense>
      )}
    </>
  );
}
