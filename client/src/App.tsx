import "@/styles/rtl-hardening.css";
import "@/styles/pos-revision-history.css";
import { Suspense, useEffect, useRef } from "react";
import { Redirect, Switch, Route } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { ConfirmHost } from "@/components/ConfirmHost";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ConnectivityProvider } from "@/contexts/ConnectivityContext";
import { CompanyProvider } from "@/contexts/CompanyContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { useServerRestart } from "@/hooks/use-server-restart";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AppLoadingState } from "@/app/AppLoadingState";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import {
  ColdStartReadOnlyBanner,
  ColdStartUnlockRoute,
  useColdStartTicketAvailable,
} from "@/components/OfflineColdStartGate";
import { authenticatedUserQueryKey } from "@/contracts/sessionQueryContracts";
import {
  applyGlobalForceRefresh,
  resetGlobalForceRefreshBaseline,
  shouldApplyGlobalForceRefresh,
} from "@/lib/globalForceRefresh";
import { CompanyWorkspaceBoundary } from "./AppHelpers";

const Login = lazy(() => import("@/pages/Login"));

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
      // An unauthenticated login page is not a target of the admin command.
      if (window.location.pathname === "/login" || window.location.pathname.startsWith("/login/")) return;
      if (checkingRef.current) return;
      checkingRef.current = true;
      try {
        const res = await fetch("/api/build-info", { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        // The server provides the current session's role-scoped refresh token
        // (regular users OR admins/owners/developers). Each tab watches only its
        // own group and shows the five-second notice when that token changes.
        if (
          typeof data.forceRefreshToken === "string" &&
          shouldApplyGlobalForceRefresh(
            data.forceRefreshToken,
            data.refreshAudience === "privileged" ? "privileged" : "regular"
          )
        ) {
          void applyGlobalForceRefresh(data.forceRefreshToken);
          return;
        }
        const ver: string = data.version ?? "";
        if (!ver || ver === "dev") return;

        if (initialVersionRef.current === null) {
          initialVersionRef.current = ver;
          return;
        }

        if (ver !== initialVersionRef.current && !notifiedRef.current) {
          notifiedRef.current = true;
          toast({
            title: "Update available",
            description: "A new version of the app is ready.",
            duration: 0,
            action: (
              <Button
                size="sm"
                variant="outline"
                data-testid="button-update-refresh"
                onClick={() => {
                  try {
                    const prefixes = ["assetRecovery:", "swReload:", "chunkReload:", "chunkRetry:"];
                    Object.keys(sessionStorage)
                      .filter((key) => prefixes.some((prefix) => key.startsWith(prefix)))
                      .forEach((key) => sessionStorage.removeItem(key));
                  } catch {
                    /* ignore */
                  }
                  window.location.reload();
                }}
              >
                Refresh
              </Button>
            ),
          });
        }
      } catch {
        /* network error — ignore, will retry next interval */
      } finally {
        checkingRef.current = false;
      }
    }

    const handleServiceWorkerUpdate = () => {
      void checkVersion();
    };

    void checkVersion();
    // Visible desktop/mobile sessions react within 15 seconds. Browsers may
    // suspend background tabs; checking on focus/visibility catches them on return.
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void checkVersion();
    }, 15_000);
    const checkOnResume = () => {
      if (document.visibilityState === "visible") void checkVersion();
    };
    window.addEventListener("erp:service-worker-updated", handleServiceWorkerUpdate);
    window.addEventListener("erp:check-build-info", handleServiceWorkerUpdate);
    window.addEventListener("focus", checkOnResume);
    document.addEventListener("visibilitychange", checkOnResume);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener("erp:service-worker-updated", handleServiceWorkerUpdate);
      window.removeEventListener("erp:check-build-info", handleServiceWorkerUpdate);
      window.removeEventListener("focus", checkOnResume);
      document.removeEventListener("visibilitychange", checkOnResume);
    };
  }, [toast]);

  return null;
}

function ServerRestartWatcher() {
  useServerRestart();
  return null;
}

function AuthenticatedRoot() {
  const { user, isLoading, error, handleLogout } = useAuthenticatedUser({ managePushAccount: true });
  // Plan batch 5: with no connection at all, a laptop with a cold-start ticket
  // may open its prepared data read-only instead of waiting to reconnect.
  const coldStartAvailable = useColdStartTicketAvailable(Boolean(error) && !user);

  // fetchAuthenticatedUser returns null only for a confirmed 401. Temporary
  // network/server failures remain errors and must never masquerade as logout.
  if (!isLoading && !error && user === null) return <Redirect to="/login" />;
  if (error && !user && coldStartAvailable) {
    return (
      <ColdStartUnlockRoute onUnlocked={() => void queryClient.resetQueries({ queryKey: authenticatedUserQueryKey })} />
    );
  }
  if (isLoading || error || !user) {
    return <AppLoadingState message={error ? "Reconnecting to your session" : undefined} />;
  }

  return (
    <ApplicationLanguageProvider>
      <CompanyProvider>
        <ServerRestartWatcher />
        <ColdStartReadOnlyBanner />
        <CompanyWorkspaceBoundary user={user} handleLogout={handleLogout} />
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
            <Toaster />
            <ConfirmHost />
          </ConnectivityProvider>
        </ThemeProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
