import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Suspense } from "react";
import { useOfflineReadScopeLifecycle } from "./useOfflineReadScopeLifecycle";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import { useLocation } from "wouter";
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

const PosShell = lazy(() => import("./PosShell").then((module) => ({ default: module.PosShell })));
const PropertiesShell = lazy(() => import("./PropertiesShell").then((module) => ({ default: module.PropertiesShell })));
const FactoryShell = lazy(() => import("./FactoryShell").then((module) => ({ default: module.FactoryShell })));
const ErpShell = lazy(() => import("./ErpShell").then((module) => ({ default: module.ErpShell })));

const WorkspaceOverlays = lazy(() =>
  import("./AuthenticatedAppOverlays").then((module) => ({ default: module.AuthenticatedAppOverlays }))
);

// Keep route checks and the leave dialog immediately available while optional overlays load.
function AuthenticatedAppOverlays() {
  return (
    <Suspense fallback={null}>
      <WorkspaceOverlays />
    </Suspense>
  );
}

interface AuthenticatedAppProps {
  user: AuthenticatedUser;
  handleLogout: () => Promise<void>;
}

export function AuthenticatedApp({ user, handleLogout }: AuthenticatedAppProps) {
  const { selectedCompany, isLoading: companyLoading, isCheckingCompanySession } = useCompany();
  useOfflineReadScopeLifecycle(selectedCompany?.id ?? null, String(user.id));
  useMobilePerformanceLifecycle();
  useWsInvalidation();
  const [currentLocation] = useLocation();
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

  if (isPOS) {
    return (
      <>
        <Suspense fallback={<AppLoadingState />}>
          <PosShell
            key={companySessionKey}
            user={user}
            posImportEnabled={posImportEnabled}
            chatUnread={chatUnread}
            handleGoBack={handleGoBack}
            handleLogout={handleLogout}
            leaveConfirmDialog={leaveConfirmDialog}
          />
        </Suspense>
        <AuthenticatedAppOverlays />
      </>
    );
  }

  if (routeState.isPropertiesCompany && routeState.isPropertiesRoute) {
    return (
      <>
        <Suspense fallback={<AppLoadingState />}>
          <PropertiesShell
            key={companySessionKey}
            user={user}
            currentLocation={currentLocation}
            handleLogout={handleLogout}
            leaveConfirmDialog={leaveConfirmDialog}
          />
        </Suspense>
        <AuthenticatedAppOverlays />
      </>
    );
  }

  if (routeState.isFactoryRoute || routeState.isFactoryCompany) {
    return (
      <>
        <Suspense fallback={<AppLoadingState />}>
          <FactoryShell
            key={companySessionKey}
            user={user}
            myAccess={access.myAccess}
            factoryDefaultPage={routeState.factoryDefaultPage}
            handleLogout={handleLogout}
            leaveConfirmDialog={leaveConfirmDialog}
          />
        </Suspense>
        <AuthenticatedAppOverlays />
      </>
    );
  }

  return (
    <>
      <Suspense fallback={<AppLoadingState />}>
        <ErpShell
          key={companySessionKey}
          user={user}
          hasErpAccess={routeState.hasErpAccess}
          handleLogout={handleLogout}
          leaveConfirmDialog={leaveConfirmDialog}
        />
      </Suspense>
      <AuthenticatedAppOverlays />
    </>
  );
}
