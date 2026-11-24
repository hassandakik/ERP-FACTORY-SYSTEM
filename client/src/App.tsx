import "@/styles/rtl-hardening.css";
import "@/styles/pos-revision-history.css";
import { Suspense, useEffect, useRef, useState } from "react";
import { Redirect, Switch, Route } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { ConfirmHost } from "@/components/ConfirmHost";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ConnectivityProvider } from "@/contexts/ConnectivityContext";
import { CompanyProvider } from "@/contexts/CompanyContext";
import { LocationProvider } from "@/contexts/LocationContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { CursorNavProvider } from "@/contexts/CursorNavContext";
import { ApplicationLanguageProvider, useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useServerRestart } from "@/hooks/use-server-restart";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AuthenticatedApp } from "@/app/AuthenticatedApp";
import { useCompany } from "@/contexts/CompanyContext";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { AppLoadingState } from "@/app/AppLoadingState";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import {
  ColdStartReadOnlyBanner,
  ColdStartUnlockRoute,
  useColdStartTicketAvailable,
} from "@/components/OfflineColdStartGate";
import { authenticatedUserQueryKey } from "@/contracts/sessionQueryContracts";
import { LegacyQueueRecoveryPanel } from "@/components/LegacyQueueRecoveryPanel";
import { resetGlobalForceRefreshBaseline } from "@/lib/globalForceRefresh";
import { applyRequestedForceRefresh, isLoginPath, isNewBuildVersion, subscribeBuildInfoChecks } from "./buildInfoWatch";

const Login = lazy(() => import("@/pages/Login"));
const ChatWidget = lazy(() => import("@/components/ChatWidget").then((module) => ({ default: module.ChatWidget })));
const UserNotesPanel = lazy(() =>
  import("@/components/UserNotesPanel").then((module) => ({ default: module.UserNotesPanel }))
);
const DateJumpDialog = lazy(() =>
  import("@/components/DateJumpDialog").then((module) => ({ default: module.DateJumpDialog }))
);
const KeyboardShortcuts = lazy(() =>
  import("@/components/KeyboardShortcuts").then((module) => ({ default: module.KeyboardShortcuts }))
);

function useIdleAuthenticatedUtilities() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let timer: number | null = null;
    let idleCallback: number | null = null;

    if (typeof window.requestIdleCallback === "function") {
      idleCallback = window.requestIdleCallback(() => setReady(true), { timeout: 1200 });
    } else {
      timer = window.setTimeout(() => setReady(true), 250);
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
    title: "Update available",
    description: "A new version of the app is ready.",
    duration: 0,
    action: (
      <Button size="sm" variant="outline" data-testid="button-update-refresh" onClick={clearRecoveryMarkersAndReload}>
        Refresh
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

function AuthenticatedUserNotesPanel() {
  const { prefs } = useUserPreferences();
  if (prefs && prefs.showNotesPanel === false) return null;
  return <UserNotesPanel />;
}

function AuthenticatedChatWidget() {
  const { prefs } = useUserPreferences();
  if (prefs && prefs.showChatWidget === false) return null;
  return <ChatWidget />;
}

function ServerRestartWatcher() {
  useServerRestart();
  return null;
}

function DeferredAuthenticatedUtilities() {
  const ready = useIdleAuthenticatedUtilities();
  if (!ready) return null;

  return (
    <Suspense fallback={null}>
      <AuthenticatedChatWidget />
      <DateJumpDialog />
      <AuthenticatedUserNotesPanel />
      <KeyboardShortcuts />
    </Suspense>
  );
}

/**
 * A resumed tab must verify its shared session before displaying records.
 * Cover the view and take keyboard focus during that brief verification,
 * preserving draft form state if the company is still the same.
 */
function CompanySessionVerificationCover() {
  const { t } = useApplicationLanguage();
  const coverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    coverRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      ref={coverRef}
      role="alertdialog"
      aria-modal="true"
      aria-label={t("company.verifyingSession")}
      tabIndex={-1}
      className="fixed inset-0 z-[2147483647] overflow-auto bg-background"
      data-testid="company-session-verification-cover"
    >
      <AppLoadingState message={t("company.verifyingSession")} />
    </div>
  );
}

/**
 * Unmount every company-owned provider, page and portal when a company switch
 * begins, not only the active route shell. Portaled dialogs disappear with
 * their owner and all local selections are recreated for the new company.
 * The CompanyProvider itself stays mounted to finish server reconciliation.
 */
function CompanyWorkspaceBoundary({
  user,
  handleLogout,
}: {
  user: AuthenticatedUser;
  handleLogout: () => Promise<void>;
}) {
  const { selectedCompany, isLoading: companyLoading, isCheckingCompanySession } = useCompany();
  const { t } = useApplicationLanguage();

  if (!selectedCompany || (companyLoading && !isCheckingCompanySession)) {
    return <AppLoadingState message={t("company.switching")} />;
  }

  return (
    <>
      <LocationProvider key={`${user.id}:${selectedCompany.id}`}>
        <DateFormatProvider>
          <CurrencyProvider>
            <CursorNavProvider>
              <LegacyQueueRecoveryPanel />
              <AuthenticatedApp user={user} handleLogout={handleLogout} />
              <DeferredAuthenticatedUtilities />
            </CursorNavProvider>
          </CurrencyProvider>
        </DateFormatProvider>
      </LocationProvider>
      {isCheckingCompanySession && <CompanySessionVerificationCover />}
    </>
  );
}

/**
 * Plan batch 5: with no connection at all, a laptop with a cold-start ticket
 * may open its prepared data read-only instead of waiting to reconnect.
 */
function useColdStartFallbackAvailable(error: unknown, user: AuthenticatedUser | null | undefined): boolean {
  const offlineWithoutUser = Boolean(error) && !user;
  const coldStartAvailable = useColdStartTicketAvailable(offlineWithoutUser);
  return offlineWithoutUser && coldStartAvailable;
}

function AuthenticatedRoot() {
  const { user, isLoading, error, handleLogout } = useAuthenticatedUser();
  const coldStartAvailable = useColdStartFallbackAvailable(error, user);

  // fetchAuthenticatedUser returns null only for a confirmed 401. Temporary
  // network/server failures remain errors and must never masquerade as logout.
  if (!isLoading && !error && user === null) return <Redirect to="/login" />;
  if (coldStartAvailable) {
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
