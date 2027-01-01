import { defined } from "@shared/defined";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { isCompanySessionQueryKey } from "@/lib/companyQueryScope";
import { announceCompanyWorkspaceTransition } from "@/lib/companyWorkspaceEvents";
import {
  beginCompanyCacheTransition,
  rememberVerifiedServerCompanyRevision,
  resumeCompanyCacheScope,
} from "@/lib/companyCacheScope";
import { useCompanySessionFollower } from "@/hooks/useCompanySessionFollower";
import { refreshRealtimeSessionScope } from "@/hooks/use-ws-invalidation";
import { fetchSessionCompany } from "@/contracts/sessionQueryContracts";
import { takeBootstrapSessionCompany } from "@/lib/appBootstrap";
import { useCompanySelectionState, type Company, type CompanySelectionOptions } from "./useCompanySelectionState";
import { clientLog } from "@/lib/clientLog";
import { refreshLists } from "@/lib/refreshGroups";
export type { Company, CompanySelectionOptions } from "./useCompanySelectionState";

interface CompanyContextType {
  selectedCompany: Company | null;
  companies: Company[];
  isLoading: boolean;
  /** True while verifying another tab's switch, without discarding unchanged forms. */
  isCheckingCompanySession: boolean;
  /** True while the server session is being moved to another company. */
  isSyncingCompany?: boolean;
  error: Error | null;
  selectCompany: (company: Company, options?: CompanySelectionOptions) => Promise<boolean>;
}

/** Exported so tests can mount a page under a fixed company without the session bootstrap. */
export const CompanyContext = createContext<CompanyContextType | undefined>(undefined);

function parseSavedCompanyId(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * A switch notification may have rejected requests behind the fence. A
 * rejected read normally retries by itself, but the query library holds
 * retries while the tab is in the background, which left a background tab
 * on the loading screen until it was opened. Restart only the mounted
 * company queries that failed or are held; never repeat mutations or
 * refetch every page.
 */
function restartStalledCompanySessionQueries() {
  refreshLists([
    {
      predicate: (query) =>
        (query.state.status === "error" || query.state.fetchStatus === "paused") &&
        isCompanySessionQueryKey(query.queryKey),
      refetchType: "active",
    },
  ]);
}

/** The bootstrap that loaded this user already reported the session company; otherwise ask the server. */
function readStartupSessionCompany() {
  const bootstrapSession = takeBootstrapSessionCompany();
  return bootstrapSession ? Promise.resolve(bootstrapSession) : fetchSessionCompany();
}

export function CompanyProvider({ children }: { children: ReactNode }) {
  const companySelectionState = useCompanySelectionState();
  const {
    selectedCompany,
    isSyncingCompany,
    externalSessionState,
    setExternalSessionState,
    showResumeVerificationCover,
    setShowResumeVerificationCover,
    initialSyncAttempt,
    selectedCompanyRef,
    initialSyncStarted,
    externalChangeObservedRef,
    switchQueueRef,
    isLoading,
    companyAssignmentsError,
    companies,
    companiesRef,
    commitCompanySelection,
    adoptServerCompany,
    selectCompany,
    scheduleInitialSyncRetry,
  } = companySelectionState;

  useEffect(() => {
    if (companies.length === 0 || selectedCompany || initialSyncStarted.current) return;

    const savedCompanyId = parseSavedCompanyId(localStorage.getItem("selectedCompanyId"));
    const savedCompany = savedCompanyId ? companies.find((company) => company.id === savedCompanyId) : undefined;
    const target = savedCompany ?? companies[0];
    if (!target) return;

    initialSyncStarted.current = true;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      void selectCompany(target, { offline: true }).catch((error: unknown) => {
        clientLog.error("[Company] Failed to activate the offline company selection.", error);
        scheduleInitialSyncRetry();
      });
      return;
    }

    void readStartupSessionCompany()
      .catch(() => ({ companyId: null, companyRevision: undefined }))
      .then(async ({ companyId: sessionCompanyId, companyRevision }) => {
        if (selectedCompanyRef.current) return;
        // A confirmed external switch during bootstrap takes precedence over a
        // saved startup preference. Do not write the session back to an old tab.
        if (externalChangeObservedRef.current) {
          const serverCompany = companiesRef.current.find((company) => company.id === sessionCompanyId);
          if (serverCompany) {
            await defined(switchQueueRef.current, "company switch queue").enqueue(async () => {
              if (!selectedCompanyRef.current) adoptServerCompany(serverCompany, companyRevision);
            });
            return;
          }
        }
        if (sessionCompanyId === target.id) {
          await defined(switchQueueRef.current, "company switch queue").enqueue(async () => {
            adoptServerCompany(target, companyRevision);
          });
          return;
        }

        const ok = await selectCompany(target);
        if (ok) return;

        const serverCompany = companies.find((company) => company.id === sessionCompanyId);
        if (serverCompany) {
          // The switch was refused, so the session still points where it did
          // and the requests already in flight were made against it.
          await defined(switchQueueRef.current, "company switch queue").enqueue(async () => {
            adoptServerCompany(serverCompany, companyRevision);
          });
          return;
        }

        clientLog.error("[Company] Failed to synchronize the initial company selection; retrying.");
        scheduleInitialSyncRetry();
      })
      .catch((error: unknown) => {
        clientLog.error("[Company] Initial company synchronization failed; retrying.", error);
        scheduleInitialSyncRetry();
      });
  }, [
    adoptServerCompany,
    companies,
    initialSyncAttempt,
    scheduleInitialSyncRetry,
    selectCompany,
    selectedCompany,
    selectedCompanyRef,
    initialSyncStarted,
    externalChangeObservedRef,
    switchQueueRef,
    companiesRef,
  ]);

  const adoptOtherTabCompany = useCallback(
    (company: Company, revision?: string | null) => {
      commitCompanySelection(company, { prefetch: true, serverSynced: true, revision });
      refreshRealtimeSessionScope();
    },
    [commitCompanySelection]
  );

  const beginExternalSessionVerification = useCallback(
    (signal: "selection" | "hint") => {
      // The cache fence is immediate: a response or submitted voucher must
      // never cross a company session another tab is known to have changed.
      beginCompanyCacheTransition();
      if (signal === "selection") {
        // This is an authoritative mismatch, not merely another tab's hint.
        setShowResumeVerificationCover(false);
        announceCompanyWorkspaceTransition();
        setExternalSessionState("switching");
        return;
      }
      // A confirmed cross-tab commit notification might mean a new company.
      // Hide old records now, but retain drafts until the server confirms it.
      setShowResumeVerificationCover(true);
      setExternalSessionState((current) => (current === "switching" ? current : "checking"));
    },
    [setExternalSessionState, setShowResumeVerificationCover]
  );
  const finishExternalSessionVerification = useCallback(() => {
    setShowResumeVerificationCover(false);
    resumeCompanyCacheScope();
    setExternalSessionState("idle");
    restartStalledCompanySessionQueries();
  }, [setExternalSessionState, setShowResumeVerificationCover]);
  const rememberExternalSessionRevision = useCallback((companyId: number, revision?: string | null) => {
    rememberVerifiedServerCompanyRevision(companyId, revision);
  }, []);

  useCompanySessionFollower({
    companiesRef,
    selectedCompanyRef,
    switchQueueRef,
    externalChangeObservedRef,
    onTransitionStart: beginExternalSessionVerification,
    onTransitionVerified: finishExternalSessionVerification,
    onVerifiedScope: rememberExternalSessionRevision,
    onAdopt: adoptOtherTabCompany,
  });

  const contextIsLoading =
    isLoading || isSyncingCompany || externalSessionState === "switching" || (companies.length > 0 && !selectedCompany);
  // Pending local changes stay covered rather than unmounting forms.
  // A confirmed external company mismatch still hard-gates the workspace.
  const isCheckingCompanySession =
    isSyncingCompany || (externalSessionState === "checking" && showResumeVerificationCover);
  const error = companyAssignmentsError instanceof Error ? companyAssignmentsError : null;
  // 329 files consume this context; publish a new object only when a field changes.
  const value = useMemo<CompanyContextType>(
    () => ({
      selectedCompany,
      companies,
      isLoading: contextIsLoading,
      isCheckingCompanySession,
      isSyncingCompany,
      error,
      selectCompany,
    }),
    [selectedCompany, companies, contextIsLoading, isCheckingCompanySession, isSyncingCompany, error, selectCompany]
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

/** Optional context for standalone product-table renderers and unit tests. */
export function useOptionalCompany() {
  return useContext(CompanyContext);
}

export function useCompany() {
  const context = useContext(CompanyContext);
  if (context === undefined) {
    throw new Error("useCompany must be used within a CompanyProvider");
  }
  return context;
}
