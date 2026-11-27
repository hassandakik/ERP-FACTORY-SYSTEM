import { Suspense } from "react";
import { useOfflineReadScopeLifecycle } from "./useOfflineReadScopeLifecycle";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import { useLocation, Redirect } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useWsInvalidation } from "@/hooks/use-ws-invalidation";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { useAppNavigation } from "./useAppNavigation";
import { useAuthenticatedAppData } from "./useAuthenticatedAppData";
import { resolveAuthenticatedAppRoute } from "./authenticatedAppRouteGuard";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { AppLoadingState } from "./AppLoadingState";
import { FactoryAccessRecovery } from "./FactoryAccessRecovery";
import { isReportPilot, reportPilot } from "./ReportBuilderPilotRoute";
import { AuthenticatedAppOverlays } from "./AuthenticatedAppOverlays";
import { useWorkspaceNavigationHistory } from "./useWorkspaceNavigationHistory";
import { preservePushNotificationIntent } from "@/lib/pushNotificationIntent";

const PosShell = lazy(() => import("./PosShell").then((module) => ({ default: module.PosShell })));
const PropertiesShell = lazy(() => import("./PropertiesShell").then((module) => ({ default: module.PropertiesShell })));
const FactoryShell = lazy(() => import("./FactoryShell").then((module) => ({ default: module.FactoryShell })));
const ErpShell = lazy(() => import("./ErpShell").then((module) => ({ default: module.ErpShell })));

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
  const isPOS = user.role === "POS";

  const {
    chatUnread,
    posImportEnabled,
    myAccess,
    myAccessLoading,
    myAccessError,
    myAccessDenied,
    retryFactoryAccess,
    factorySettings,
  } = useAuthenticatedAppData({
    selectedCompanyId: selectedCompany?.id,
    companyType: selectedCompany?.companyType,
    userPresent: true,
    isPOS,
    userRole: user.role ?? undefined,
  });

  if (!selectedCompany || (companyLoading && !isCheckingCompanySession)) return <AppLoadingState />;
  if (isReportPilot(currentLocation, selectedCompany.role)) return reportPilot(user.id, selectedCompany.id);
  const isAdminOwner = user.role === "Admin" || user.role === "Owner" || user.role === "Developer";
  const routeState = resolveAuthenticatedAppRoute({
    currentLocation,
    companyType: selectedCompany.companyType,
    isAdminOwner,
    userRole: user.role,
    myAccess,
    myAccessLoading,
    myAccessError,
    myAccessDenied,
    factorySettings,
  });

  if (routeState.decision.kind === "access-denied") {
    return <FactoryAccessRecovery onRetry={retryFactoryAccess} onLogout={handleLogout} />;
  }
  if (routeState.decision.kind === "loading") return <AppLoadingState message="Loading Factory access" />;
  if (routeState.decision.kind === "bootstrap-error")
    return <AppLoadingState message="Loading Factory access" showRecovery />;
  if (routeState.decision.kind === "redirect")
    return <Redirect replace to={preservePushNotificationIntent(routeState.decision.to, window.location.search)} />;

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
            myAccess={myAccess}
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
