import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Suspense, type ReactNode, useEffect, useState } from "react";
import { useOfflineReadScopeLifecycle } from "./useOfflineReadScopeLifecycle";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import { useLocation, useSearch } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useWsInvalidation } from "@/hooks/use-ws-invalidation";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { useAppNavigation } from "./useAppNavigation";
import { useAuthenticatedAppData } from "./useAuthenticatedAppData";
import { resolveAuthenticatedAppRoute } from "./authenticatedAppRouteGuard";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { AppLoadingState } from "./AppLoadingState";
import { AppWorkspaceRedirect } from "./AppWorkspaceRedirect";
import { FactoryAccessRecovery } from "./FactoryAccessRecovery";
import { isReportPilot, reportPilot } from "./ReportBuilderPilotRoute";
import { useWorkspaceNavigationHistory } from "./useWorkspaceNavigationHistory";
import { voidAsync } from "@/lib/voidAsync";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOrderCompanySwitch } from "./RetailOrderCompanySwitch";

const PosShell = lazy(() => import("./PosShell").then((module) => ({ default: module.PosShell })));
const PropertiesShell = lazy(() => import("./PropertiesShell").then((module) => ({ default: module.PropertiesShell })));
const FactoryShell = lazy(() => import("./FactoryShell").then((module) => ({ default: module.FactoryShell })));
const ErpShell = lazy(() => import("./ErpShell").then((module) => ({ default: module.ErpShell })));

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
function WorkspaceFrame({ children }: { children: ReactNode }) {
  const overlaysReady = useOptionalOverlaysReady();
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

interface AuthenticatedAppProps {
  user: AuthenticatedUser;
  handleLogout: () => Promise<void>;
}

export function AuthenticatedApp({ user, handleLogout }: AuthenticatedAppProps) {
  const { selectedCompany, isLoading: companyLoading, isCheckingCompanySession } = useCompany();
  useOfflineReadScopeLifecycle(
    selectedCompany?.id ?? null,
    String(user.id),
    selectedCompany?.companyType,
    selectedCompany?.role
  );
  useMobilePerformanceLifecycle();
  useWsInvalidation();
  const [currentLocation] = useLocation();
  const search = useSearch();
  useWorkspaceNavigationHistory(currentLocation, user, selectedCompany);
  const { showLeaveConfirm, setShowLeaveConfirm, handleGoBack, handleConfirmLeave } = useAppNavigation();
  const isPOS = hasRolePermission(user.role, "pos.terminal");

  const { chatUnread, posImportEnabled, retryFactoryAccess, ...access } = useAuthenticatedAppData({
    selectedCompanyId: selectedCompany?.id,
    companyType: selectedCompany?.companyType,
    userPresent: true,
    isPOS,
    userRole: user.role ?? undefined,
  });

  if (!selectedCompany || (companyLoading && !isCheckingCompanySession)) return <AppLoadingState />;
  const onlineOrder = parseOnlineOrderLink(currentLocation, search);
  if (onlineOrder && onlineOrder.companyId !== selectedCompany.id) {
    return <RetailOrderCompanySwitch order={onlineOrder} />;
  }
  if (isReportPilot(currentLocation, selectedCompany.role)) return reportPilot(user.id, selectedCompany.id);
  const isAdminOwner = hasRolePermission(user.role, "company.privileged");
  const routeState = resolveAuthenticatedAppRoute({
    currentLocation,
    companyType: selectedCompany.companyType,
    isAdminOwner,
    userRole: user.role,
    ...access,
  });

  if (routeState.decision.kind === "access-denied") {
    return <FactoryAccessRecovery onRetry={retryFactoryAccess} onLogout={handleLogout} />;
  }
  if (routeState.decision.kind === "loading") return <AppLoadingState message="Loading Factory access" />;
  if (routeState.decision.kind === "bootstrap-error")
    return <AppLoadingState message="Loading Factory access" showRecovery />;
  if (routeState.decision.kind === "redirect") return <AppWorkspaceRedirect to={routeState.decision.to} />;

  const leaveConfirmDialog = (
    <AppLeaveConfirmDialog open={showLeaveConfirm} onOpenChange={setShowLeaveConfirm} onConfirm={handleConfirmLeave} />
  );

  // The company switch is intentionally SPA-native, but company-owned pages can
  // still hold local component state and active query observers that were
  // created under the previous server session. Key the workspace shell to the
  // active company so a successful switch rebuilds that subtree immediately.
  // CompanyContext has already cancelled/removed the previous company's query
  // cache before committing this ID, so the remounted page fetches fresh data
  // for the new company without requiring a browser refresh.
  const companySessionKey = selectedCompany.id;
  const shellProps = { user, handleLogout: voidAsync(handleLogout), leaveConfirmDialog };

  if (isPOS) {
    return (
      <WorkspaceFrame>
        <PosShell
          key={companySessionKey}
          {...shellProps}
          posImportEnabled={posImportEnabled}
          chatUnread={chatUnread}
          handleGoBack={handleGoBack}
        />
      </WorkspaceFrame>
    );
  }

  if (routeState.isPropertiesCompany && routeState.isPropertiesRoute) {
    return (
      <WorkspaceFrame>
        <PropertiesShell key={companySessionKey} {...shellProps} currentLocation={currentLocation} />
      </WorkspaceFrame>
    );
  }

  if (routeState.isFactoryRoute || routeState.isFactoryCompany) {
    return (
      <WorkspaceFrame>
        <FactoryShell
          key={companySessionKey}
          {...shellProps}
          myAccess={access.myAccess}
          factoryDefaultPage={routeState.factoryDefaultPage}
        />
      </WorkspaceFrame>
    );
  }

  return (
    <WorkspaceFrame>
      <ErpShell key={companySessionKey} {...shellProps} hasErpAccess={routeState.hasErpAccess} />
    </WorkspaceFrame>
  );
}
