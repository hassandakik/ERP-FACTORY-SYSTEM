import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { sessionKeys } from "@/lib/queryKeys";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { setAppTimezone, setFactoryAccountingModuleAccess } from "@/lib/queryClient";
import { accessQueryPolicy, liveCountQueryPolicy, stableSettingsQueryPolicy } from "@/lib/queryPolicies";
import { useToast } from "@/hooks/use-toast";
import { isFactoryAccessDenied, shouldRetryFactoryAccess } from "./factoryAccessBootstrap";
import { API } from "@/lib/api/endpoints";
import { shellText } from "@/i18n/catalog/shell";

export interface FactoryAccess {
  fullAccess: boolean;
  pageKeys: string[];
  hasErpAccess: boolean;
  hasFactoryAccess: boolean;
  companyId?: number;
  companyName?: string;
  hiddenCostFields?: string[];
}

interface CompanySettings {
  timezone?: string;
  posExcelImportEnabled?: boolean;
}

interface UseAuthenticatedAppDataOptions {
  selectedCompanyId?: number;
  companyType?: string | null;
  userPresent: boolean;
  isPOS: boolean;
  userRole?: string;
}

export function useAuthenticatedAppData({
  selectedCompanyId,
  companyType,
  userPresent,
  isPOS,
  userRole,
}: UseAuthenticatedAppDataOptions) {
  const { toast } = useToast();
  const prevUnreadRef = useRef<number>(-1);
  const isFactoryCompany = companyType === "factory" || companyType === "factory_v2";
  const factoryBootstrapEnabled = userPresent && !isPOS && !!selectedCompanyId && isFactoryCompany;
  const privilegedAccountingRole = hasRolePermission(userRole, "system.admin");

  const { data: chatUnread } = useQuery<{ count: number }>({
    queryKey: companyQueryKey("/api/chat/unread-count", selectedCompanyId),
    ...liveCountQueryPolicy(60_000),
    enabled: isPOS && userPresent && !!selectedCompanyId,
  });

  useEffect(() => {
    if (!isPOS) return;
    const count = chatUnread?.count || 0;
    if (prevUnreadRef.current === -1) {
      prevUnreadRef.current = count;
      return;
    }
    if (count > prevUnreadRef.current) {
      toast({ title: shellText("shell.newMessage"), description: shellText("shell.unreadMessages", { count }) });
    }
    prevUnreadRef.current = count;
  }, [chatUnread?.count, isPOS, toast]);

  const { data: companySettings } = useQuery<CompanySettings>({
    queryKey: sessionKeys.companySettings(selectedCompanyId),
    ...stableSettingsQueryPolicy,
    enabled: userPresent && !!selectedCompanyId && !hasRolePermission(userRole, "restricted.erp_tester"),
  });

  useEffect(() => {
    setAppTimezone(companySettings?.timezone);
  }, [companySettings?.timezone]);

  const {
    data: myAccess,
    isLoading: myAccessLoading,
    isError: myAccessError,
    error: myAccessFailure,
    refetch: refetchMyAccess,
  } = useQuery<FactoryAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompanyId),
    ...accessQueryPolicy,
    enabled: factoryBootstrapEnabled,
    retry: shouldRetryFactoryAccess,
  });

  const {
    data: myPermissions = [],
    isFetched: myPermissionsFetched,
    isError: myPermissionsError,
    refetch: refetchMyPermissions,
  } = useQuery<Array<{ featureKey: string; enabled: boolean }>>({
    queryKey: companyQueryKey("/api/my-permissions", selectedCompanyId),
    ...accessQueryPolicy,
    enabled: factoryBootstrapEnabled && !privilegedAccountingRole,
  });

  const accountingPermission = privilegedAccountingRole
    ? true
    : hasRolePermission(userRole, "company.normal_user")
      ? myPermissions.find((row) => row.featureKey === "mod_accounting")?.enabled === true
      : myPermissions.find((row) => row.featureKey === "mod_accounting")?.enabled !== false;
  const accountingPermissionReady = !factoryBootstrapEnabled || privilegedAccountingRole || myPermissionsFetched;

  useEffect(() => {
    if (!factoryBootstrapEnabled) {
      setFactoryAccountingModuleAccess(null);
      return;
    }
    if (!accountingPermissionReady) {
      setFactoryAccountingModuleAccess(null);
      return;
    }
    setFactoryAccountingModuleAccess(accountingPermission);
    return () => setFactoryAccountingModuleAccess(null);
  }, [accountingPermission, accountingPermissionReady, factoryBootstrapEnabled]);

  const { data: factorySettings } = useQuery<Record<string, unknown>>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompanyId),
    queryFn: async () => {
      const response = await fetch(API.factory.settings.path);
      return response.ok ? response.json() : {};
    },
    ...stableSettingsQueryPolicy,
    enabled: factoryBootstrapEnabled,
  });
  const buildAuthenticatedAppDataResult = () => ({
    chatUnread,
    posImportEnabled: companySettings?.posExcelImportEnabled === true,
    myAccess,
    myAccessLoading: myAccessLoading || (factoryBootstrapEnabled && !accountingPermissionReady),
    myAccessError: myAccessError || myPermissionsError,
    myAccessDenied: factoryBootstrapEnabled && isFactoryAccessDenied(myAccessFailure),
    retryFactoryAccess: async () => {
      await Promise.all([refetchMyAccess(), ...(!privilegedAccountingRole ? [refetchMyPermissions()] : [])]);
    },
    factorySettings,
  });
  return buildAuthenticatedAppDataResult();
}
