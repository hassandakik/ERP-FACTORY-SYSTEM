import "@/styles/rtl-hardening.css";
import "@/styles/pos-revision-history.css";
import { Suspense, useEffect, useRef } from "react";
import { Redirect, Switch, Route } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { SystemOfflineGate } from "@/components/SystemOfflineGate";
import { ConfirmHost } from "@/components/ConfirmHost";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ConnectivityProvider, useConnectivity } from "@/contexts/ConnectivityContext";
import { CompanyProvider } from "@/contexts/CompanyContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { useServerRestart } from "@/hooks/use-server-restart";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ShellMessage, shellText } from "@/i18n/catalog/shell";
import { AppLoadingState } from "@/app/AppLoadingState";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { ColdStartReadOnlyBanner, useColdStartTicketAvailable } from "@/components/OfflineColdStartGate";
import { resetGlobalForceRefreshBaseline } from "@/lib/globalForceRefresh";
import { applyRequestedForceRefresh, isLoginPath, isNewBuildVersion, subscribeBuildInfoChecks } from "./buildInfoWatch";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { loadAppToaster, loadOfflineSavedWorkspace } from "@/lib/offline/loadOfflineSavedWorkspace";

import { canTrySavedWorkspace } from "@/app/offlineWorkspaceAvailability";

const OfflineSavedWorkspace = lazy(loadOfflineSavedWorkspace);
const Toaster = lazy(loadAppToaster);
const Login = lazy(() => import("@/pages/Login"));
// The authenticated workspace is never needed by the login or session-check screen.
const CompanyWorkspaceBoundary = lazy(() =>
  import("./AppHelpers").then((module) => ({ default: module.CompanyWorkspaceBoundary }))
);

function clearRecoveryMarkersAndReload() {
  try {
    const prefixes = ["assetRecovery:", "swReload:", "chunkReload:", "chunkRetry:"];
    Object.keys(sessionStorage)
      .filter((key) => prefixes.some((prefix) => key.startsWith(prefix)))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    /* ignore */
  }
  window.location.reload();
}

function showUpdateAvailableToast(toast: ReturnType<typeof useToast>["toast"]) {
  toast({
    title: shellText("shell.updateAvailable"),
    description: shellText("shell.newVersionReady"),
    duration: 0,
    action: (
      <Button size="sm" variant="outline" data-testid="button-update-refresh" onClick={clearRecoveryMarkersAndReload}>
        <ShellMessage k="shell.refresh" />
      </Button>
    ),
  });
}

function UpdateBanner() {
  const { toast } = useToast();
  const notifiedRef = useRef(false);
  const initialVersionRef = useRef<string | null>(null);
  const checkingRef = useRef(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;

    // The listener only mounts after /api/auth/me confirms the user. Reset
    // the last-seen token on each mount so login is not a refresh command.
    resetGlobalForceRefreshBaseline();
    let active = true;

    async function checkVersion() {
      if (isLoginPath()) return;
      if (checkingRef.current) return;
      checkingRef.current = true;
      try {
        const res = await fetch("/api/build-info", { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (applyRequestedForceRefresh(data)) return;
        if (isNewBuildVersion(data.version ?? "", initialVersionRef) && !notifiedRef.current) {
          notifiedRef.current = true;
          showUpdateAvailableToast(toast);
        }
      } catch {
        /* network error — ignore, will retry next interval */
      } finally {
        checkingRef.current = false;
      }
    }

    const unsubscribe = subscribeBuildInfoChecks(checkVersion);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [toast]);

  return null;
}

function ServerRestartWatcher() {
  useServerRestart();
  return null;
}

/**
 * Plan batch 5: with no connection at all, a laptop with a cold-start ticket
 * may open its prepared data read-only instead of waiting to reconnect.
 */
function useColdStartFallbackAvailable(error: unknown, user: AuthenticatedUser | null | undefined): boolean {
  const { isOnline } = useConnectivity();
  const offlineWithoutUser = canTrySavedWorkspace(user, error, isOnline);
  const coldStartAvailable = useColdStartTicketAvailable(offlineWithoutUser);
  return offlineWithoutUser && coldStartAvailable;
}

function AuthenticatedRoot() {
  const { user, isLoading, error, handleLogout } = useAuthenticatedUser({ managePushAccount: true });
  const coldStartAvailable = useColdStartFallbackAvailable(error, user);

  // fetchAuthenticatedUser returns null only for a confirmed 401. Temporary
  // network/server failures remain errors and must never masquerade as logout.
  if (!isLoading && !error && user === null) return <Redirect replace to="/login" />;
  if (coldStartAvailable) {
    return (
      <Suspense fallback={<AppLoadingState />}>
        <OfflineSavedWorkspace />
      </Suspense>
    );
  }
  if (isLoading || error || !user) {
    return <AppLoadingState message={error ? shellText("shell.reconnectingToYourSession") : undefined} />;
  }

  return (
    <ApplicationLanguageProvider>
      <CompanyProvider>
        <ServerRestartWatcher />
        {OFFLINE_MODE_ENABLED && <ColdStartReadOnlyBanner />}
        <Suspense fallback={<AppLoadingState />}>
          <CompanyWorkspaceBoundary user={user} handleLogout={handleLogout} />
        </Suspense>
        <UpdateBanner key={`${user.id}:${user.role}`} />
      </CompanyProvider>
    </ApplicationLanguageProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeProvider>
          <ConnectivityProvider>
            <Switch>
              <Route path="/login">
                <ApplicationLanguageProvider>
                  <Suspense fallback={<AppLoadingState />}>
                    <Login />
                  </Suspense>
                </ApplicationLanguageProvider>
              </Route>
              <Route>
                <AuthenticatedRoot />
              </Route>
            </Switch>
            <Suspense fallback={null}>
              <Toaster />
            </Suspense>
            <ConfirmHost />
            <SystemOfflineGate />
          </ConnectivityProvider>
        </ThemeProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
