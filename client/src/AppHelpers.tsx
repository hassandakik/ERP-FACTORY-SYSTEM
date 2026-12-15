// Extracted from ./App.tsx
import { Suspense, useEffect, useRef, useState } from "react";
import { LocationProvider } from "@/contexts/LocationContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { CursorNavProvider } from "@/contexts/CursorNavContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useCompany } from "@/contexts/CompanyContext";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { AppLoadingState } from "@/app/AppLoadingState";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { LegacyQueueRecoveryPanel } from "@/components/LegacyQueueRecoveryPanel";

const AuthenticatedApp = lazy(() =>
  import("@/app/AuthenticatedApp").then((module) => ({ default: module.AuthenticatedApp }))
);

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
export function CompanyWorkspaceBoundary({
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
              <Suspense fallback={<AppLoadingState />}>
                <AuthenticatedApp user={user} handleLogout={handleLogout} />
              </Suspense>
              <DeferredAuthenticatedUtilities />
            </CursorNavProvider>
          </CurrencyProvider>
        </DateFormatProvider>
      </LocationProvider>
      {isCheckingCompanySession && <CompanySessionVerificationCover />}
    </>
  );
}
