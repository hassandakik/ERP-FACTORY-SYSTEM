// Extracted from ./CompanyContext.tsx
import { defined } from "@shared/defined";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { CompanyRules } from "@shared/companyRules";
import { retailWorkspaceLandingPath } from "@shared/retailWorkspaceLanding";
import { queryClient, setAppTimezone } from "@/lib/queryClient";
import type { CompanySwitchResult } from "./companySwitchRequest";
import { cancelCompanySessionQueries, removeCompanySessionQueries } from "@/lib/companyQueryScope";
import { refetchAuthenticatedUser, refetchCompanySessionQueries } from "./companySessionRefetch";
import { createCompanySwitchQueue, type CompanySwitchQueue } from "@/lib/companySwitchQueue";
import { publishCompanySessionCommit } from "@/lib/companySessionSync";
import { announceCompanyWorkspaceTransition } from "@/lib/companyWorkspaceEvents";
import {
  activateCompanyCacheScope,
  beginCompanyCacheTransition,
  rememberVerifiedServerCompanyRevision,
  resumeCompanyCacheScope,
} from "@/lib/companyCacheScope";
import { refreshRealtimeSessionScope } from "@/hooks/use-ws-invalidation";
import { authenticatedUserQueryKey, userCompaniesQueryOptions } from "@/contracts/sessionQueryContracts";
import type { CompanyType, UserCompanyAssignment } from "@/contracts/sessionContracts";

// Loaded lazily: the prefetch plan only runs after first paint, so it stays out
// of the static entry graph.
function scheduleReferencePrefetchLazily(company: Company) {
  void import("./referencePrefetchPlan").then((plan) =>
    plan.scheduleReferencePrefetch(queryClient, company.id, company.companyType, company.role)
  );
}

export interface Company {
  id: number;
  code: string;
  name: string;
  active: boolean;
  role?: string;
  companyType: CompanyType;
  displayCurrency?: string | null;
  specialRules?: CompanyRules;
  partnerName?: string | null;
  partnerNameAr?: string | null;
  assignedLocationId?: number | null;
  posStation?: number | null;
  cashAccountId?: number | null;
  canSellNegativeStock?: boolean | null;
  posViewOnly?: boolean | null;
  daybookEditDays?: number | null;
  canAccessCustomers?: boolean | null;
  canDeleteRecords?: boolean | null;
}

export interface CompanySelectionOptions {
  offline?: boolean;
}

interface CompanyCommitOptions {
  prefetch: boolean;
  serverSynced: boolean;
  revision?: string | null;
  /** False when another tab already wrote the selection to localStorage. */
  persist?: boolean;
}

function mapCompanyAssignment(assignment: UserCompanyAssignment): Company {
  return {
    id: assignment.companyId,
    code: assignment.companyCode,
    name: assignment.companyName,
    active: assignment.companyActive,
    role: assignment.role,
    companyType: assignment.companyType,
    displayCurrency: assignment.displayCurrency,
    specialRules: assignment.specialRules,
    partnerName: assignment.partnerName,
    partnerNameAr: assignment.partnerNameAr,
    assignedLocationId: assignment.assignedLocationId,
    posStation: assignment.posStation,
    cashAccountId: assignment.cashAccountId,
    canSellNegativeStock: assignment.canSellNegativeStock,
    posViewOnly: assignment.posViewOnly,
    daybookEditDays: assignment.daybookEditDays,
    canAccessCustomers: assignment.canAccessCustomers,
    canDeleteRecords: assignment.canDeleteRecords,
  };
}

/** The selected company with the rules and partner name last saved in Settings. */
function withSavedSettings(selected: Company | null, companies: Company[]): Company | null {
  const saved = companies.find((company) => company.id === selected?.id);
  if (!selected || !saved) return selected;
  const { specialRules, partnerName, partnerNameAr } = saved;
  return { ...selected, specialRules, partnerName, partnerNameAr };
}

/**
 * Drops the previous company's queries. A switched user (from set-company)
 * replaces the signed-in user in the same synchronous step as the company
 * commit that follows, so its new role and flags render with it and the app
 * is not reloaded; without one, a real switch reloads the signed-in user.
 */
function clearPreviousCompanySession(user: CompanySwitchResult["user"], isInitialActivation: boolean) {
  // Initial activation keeps the signed-in user as it is.
  const switchedUser = isInitialActivation ? undefined : user;
  removeCompanySessionQueries(queryClient, { resetAuthenticatedUser: !isInitialActivation && !switchedUser });
  if (switchedUser) queryClient.setQueryData(authenticatedUserQueryKey, switchedUser);
}

export function useCompanySelectionState() {
  const [, navigate] = useLocation();
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [isSyncingCompany, setIsSyncingCompany] = useState(false);
  const [externalSessionState, setExternalSessionState] = useState<"idle" | "checking" | "switching">("idle");
  // Shown only while another tab's switch notification is being verified. An
  // ordinary tab return is checked quietly and never covers or fences the page.
  const [showResumeVerificationCover, setShowResumeVerificationCover] = useState(false);
  const [initialSyncAttempt, setInitialSyncAttempt] = useState(0);
  const selectedCompanyRef = useRef<Company | null>(null);
  const lastSyncedCompanyId = useRef<number | null>(null);
  const initialSyncStarted = useRef(false);
  const externalChangeObservedRef = useRef(false);
  const initialRetryTimer = useRef<number | null>(null);
  const switchQueueRef = useRef<CompanySwitchQueue | null>(null);

  if (!switchQueueRef.current) {
    switchQueueRef.current = createCompanySwitchQueue((busy) => {
      if (busy) announceCompanyWorkspaceTransition();
      setIsSyncingCompany(busy);
    });
  }

  const {
    data: userCompanyAssignments,
    isLoading,
    error: companyAssignmentsError,
  } = useQuery(userCompaniesQueryOptions());

  // Derived once per server response so the company context value stays stable.
  const companies: Company[] = useMemo(
    () =>
      (userCompanyAssignments ?? [])
        .filter((assignment) => assignment.companyActive === true)
        .map(mapCompanyAssignment)
        .filter(
          (company, index, allCompanies) => index === allCompanies.findIndex((candidate) => candidate.id === company.id)
        ),
    [userCompanyAssignments]
  );
  const companiesRef = useRef(companies);
  companiesRef.current = companies;

  const commitCompanySelection = useCallback(
    (company: Company, options: CompanyCommitOptions) => {
      const previousCompany = selectedCompanyRef.current;
      activateCompanyCacheScope(company.id);
      if (options.serverSynced) rememberVerifiedServerCompanyRevision(company.id, options.revision);
      setAppTimezone(null);
      lastSyncedCompanyId.current = options.serverSynced ? company.id : null;
      selectedCompanyRef.current = company;
      setSelectedCompany(company);
      if (options.persist !== false) localStorage.setItem("selectedCompanyId", company.id.toString());
      // Do not carry the previous company's document/detail URL into Retail.
      // Do this only on a real company change, not initial boot or a deep link.
      if (previousCompany && previousCompany.id !== company.id && company.companyType === "retail") {
        navigate(retailWorkspaceLandingPath(company.role), { replace: true });
      }
      if (options.prefetch) scheduleReferencePrefetchLazily(company);
    },
    [navigate]
  );

  /**
   * Adopts the company the server session already points at.
   *
   * This is not a switch: no request has gone anywhere else, so there is
   * nothing stale to clear. Cancelling and removing here used to abort every
   * query the page had already started — the sidebar, the route's own data —
   * and then drop their cache entries, so each page loaded twice on entry and
   * the aborted requests surfaced as "the operation was aborted" errors. The
   * cache is in-memory only and logout clears it, so anything already fetched
   * belongs to this user and this company. Just commit the selection.
   */
  const adoptServerCompany = useCallback(
    (company: Company, revision?: string | null) => {
      commitCompanySelection(company, { prefetch: true, serverSynced: true, revision });
    },
    [commitCompanySelection]
  );

  const performCompanySelection = useCallback(
    async (company: Company, options: CompanySelectionOptions = {}): Promise<boolean> => {
      if (selectedCompanyRef.current?.id === company.id) {
        if (options.offline || lastSyncedCompanyId.current === company.id) return true;
      }

      const isInitialActivation = selectedCompanyRef.current === null;
      let refusedSwitch = false;
      if (!isInitialActivation) beginCompanyCacheTransition();
      try {
        await cancelCompanySessionQueries(queryClient);

        if (options.offline) {
          removeCompanySessionQueries(queryClient, {
            resetAuthenticatedUser: !isInitialActivation,
          });
          commitCompanySelection(company, { prefetch: false, serverSynced: false });
          return true;
        }

        // Loaded on the first switch: it is not needed to start the app.
        const switched = await (await import("./companySwitchRequest")).switchCompanyOnServer(company.id);
        if (!switched.ok) {
          refusedSwitch = true;
          return false;
        }

        clearPreviousCompanySession(switched.user, isInitialActivation);
        commitCompanySelection(company, { prefetch: true, serverSynced: true, revision: switched.revision });
        publishCompanySessionCommit(company.id);
        // The WebSocket's company/user scope is captured when it connects. Since
        // company switching is now SPA-native (no page reload), replace the socket
        // after the server session changes so realtime events follow this company.
        refreshRealtimeSessionScope();

        if (isInitialActivation) refetchAuthenticatedUser();

        return true;
      } finally {
        // A denied switch or transport error must reopen the existing
        // company's read scope without exposing a stale in-flight response.
        resumeCompanyCacheScope();
        // Do not start recovery reads until the old company's scope is
        // verified again. They would otherwise fail against transition mode.
        if (refusedSwitch) refetchCompanySessionQueries();
      }
    },
    [commitCompanySelection]
  );

  const selectCompany = useCallback(
    (company: Company, options: CompanySelectionOptions = {}) =>
      defined(switchQueueRef.current, "company switch queue").enqueue(() => performCompanySelection(company, options)),
    [performCompanySelection]
  );

  const scheduleInitialSyncRetry = useCallback(() => {
    if (initialRetryTimer.current !== null) return;
    initialRetryTimer.current = window.setTimeout(() => {
      initialRetryTimer.current = null;
      initialSyncStarted.current = false;
      setInitialSyncAttempt((attempt) => attempt + 1);
    }, 2000);
  }, []);

  useEffect(
    () => () => {
      if (initialRetryTimer.current !== null) window.clearTimeout(initialRetryTimer.current);
    },
    []
  );
  const currentCompany = useMemo(() => withSavedSettings(selectedCompany, companies), [selectedCompany, companies]);
  return {
    selectedCompany: currentCompany,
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
  };
}
