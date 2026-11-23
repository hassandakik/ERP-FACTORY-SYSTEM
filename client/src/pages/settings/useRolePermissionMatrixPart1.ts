// Extracted from ./RolePermissionMatrix.tsx
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { type RoleRuleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessDecision } from "@shared/accessControlV2";
import { type Catalog } from "./RolePermissionMatrixSection1";

export function useRolePermissionMatrixPart1() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const queryClient = useQueryClient();
  const [role, setRole] = useState("Manager");
  const [group, setGroup] = useState("all");
  const [search, setSearch] = useState("");
  const [bulkAction, setBulkAction] = useState<AccessControlAction | "all">("all");
  const [draft, setDraft] = useState<Map<RoleRuleKey, AccessDecision>>(new Map());
  const [reason, setReason] = useState("");
  const [showReview, setShowReview] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const catalog = useQuery<Catalog>({
    queryKey: ["/api/permissions-v2/catalog", companyId],
    queryFn: async () => {
      const response = await fetch("/api/permissions-v2/catalog", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(`Permission catalog unavailable (HTTP ${response.status})`);
      return response.json() as Promise<Catalog>;
    },
    enabled: !!companyId,
    retry: false,
  });
  return {
    selectedCompany,
    companyId,
    queryClient,
    role,
    setRole,
    group,
    setGroup,
    search,
    setSearch,
    bulkAction,
    setBulkAction,
    draft,
    setDraft,
    reason,
    setReason,
    showReview,
    setShowReview,
    notice,
    setNotice,
    catalog,
  };
}
