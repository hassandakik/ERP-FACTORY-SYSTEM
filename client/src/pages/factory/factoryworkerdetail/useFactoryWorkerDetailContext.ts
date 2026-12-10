// Extracted from ./useFactoryWorkerDetailState.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useRef, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { FactoryWorkerDocument } from "@shared/schema";
import type { WorkerDetailTabSettings } from "./useFactoryWorkerDetailModelTypes";

export function useFactoryWorkerDetailContext() {
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const [, navigate] = useLocation();
  useEscapeToParent("/factory/payroll-hub?section=workers");
  const [, params] = useRoute("/factory/workers/:id");
  const workerId = params?.id ? parseInt(params.id) : null;
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<FactoryWorkerDocument | null>(null);

  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: ["/api/auth/me"] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const { data: tabSettings } = useQuery<WorkerDetailTabSettings>({
    queryKey: companyQueryKey("/api/factory/settings", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch("/api/factory/settings");
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  return {
    selectedCompany,
    wrapAdminAction,
    AdminDialog,
    navigate,
    params,
    workerId,
    toast,
    recordChanges,
    fileInputRef,
    docInputRef,
    uploadingDoc,
    setUploadingDoc,
    viewingDoc,
    setViewingDoc,
    currentUser,
    isDeveloper,
    tabSettings,
    myAccess,
  };
}
