// Extracted from ./UserAccessOverrides.tsx
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { type RoleRuleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import { type Directory } from "./UserAccessOverridesSection1";

export async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error(`Access API returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export function useUserAccessOverridesPart1() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const client = useQueryClient();
  const [userId, setUserId] = useState("");
  const [module, setModule] = useState("all");
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<Map<RoleRuleKey, AccessDecision>>(new Map());
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [previewResource, setPreviewResource] = useState<AccessControlResource>("erp.vouchers");
  const [previewAction, setPreviewAction] = useState<AccessControlAction>("view");

  const members = useQuery<Directory>({
    queryKey: ["/api/permissions-v2/users", companyId],
    queryFn: () => readJson<Directory>("/api/permissions-v2/users"),
    enabled: !!companyId,
    retry: false,
  });
  return {
    selectedCompany,
    companyId,
    client,
    userId,
    setUserId,
    module,
    setModule,
    filter,
    setFilter,
    draft,
    setDraft,
    reason,
    setReason,
    confirm,
    setConfirm,
    message,
    setMessage,
    previewResource,
    setPreviewResource,
    previewAction,
    setPreviewAction,
    members,
  };
}
