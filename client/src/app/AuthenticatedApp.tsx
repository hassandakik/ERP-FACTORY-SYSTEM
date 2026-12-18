import { useWorkspaceAccess } from "./useWorkspaceAccess";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { resolveAuthenticatedAppRoute } from "./authenticatedAppRouteGuard";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { AppLoadingState } from "./AppLoadingState";
import { AppWorkspaceRedirect } from "./AppWorkspaceRedirect";
import { FactoryAccessRecovery } from "./FactoryAccessRecovery";
import { isReportPilot, reportPilot } from "./ReportBuilderPilotRoute";
import { voidAsync } from "@/lib/voidAsync";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOrderCompanySwitch } from "./RetailOrderCompanySwitch";
import { WorkspaceFrame } from "./WorkspaceFrame";
const PosShell = lazy(() => import("./PosShell").then((module) => ({ default: module.PosShell })));
const PropertiesShell = lazy(() => import("./PropertiesShell").then((module) => ({ default: module.PropertiesShell })));
const FactoryShell = lazy(() => import("./FactoryShell").then((module) => ({ default: module.FactoryShell })));
const ErpShell = lazy(() => import("./ErpShell").then((module) => ({ default: module.ErpShell })));

interface AuthenticatedAppProps {
  user: AuthenticatedUser;
  handleLogout: () => Promise<void>;
}

export function AuthenticatedApp({ user, handleLogout }: AuthenticatedAppProps) {
  const {
    selectedCompany,
    companyLoading,
    isCheckingCompanySession,
    currentLocation,
    search,
    showLeaveConfirm,
    setShowLeaveConfirm,
    handleGoBack,
    handleConfirmLeave,
    isPOS,
    chatUnread,
    posImportEnabled,
    retryFactoryAccess,
    access,
  } = useWorkspaceAccess(user);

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
