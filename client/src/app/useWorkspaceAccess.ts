import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useOfflineReadScopeLifecycle } from "./useOfflineReadScopeLifecycle";
import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import { useLocation, useSearch } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useWsInvalidation } from "@/hooks/use-ws-invalidation";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import { useAppNavigation } from "./useAppNavigation";
import { useAuthenticatedAppData } from "./useAuthenticatedAppData";
import { useWorkspaceNavigationHistory } from "./useWorkspaceNavigationHistory";
export function useWorkspaceAccess(user: AuthenticatedUser) {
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
  return {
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
  };
}
