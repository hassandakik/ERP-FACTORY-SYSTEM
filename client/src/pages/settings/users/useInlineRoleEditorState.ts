// Extracted from ./InlineRoleEditorView.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import type { Company, LedgerAccount, Location } from "@shared/schema";
import {
  CREATE_ONLY_ROLE,
  ROLE_OPTIONS,
  ROLE_PRESETS,
  type InlineRoleEditorProps,
  type RolePreset,
} from "./InlineRoleEditorROLE_PRESETS";
import { applyEditingRole, resetRoleForm, saveRoleAssignment, type RoleSaveInput } from "./inlineRoleEditorForm";
import { API } from "@/lib/api/endpoints";

function useRoleFormState(activeCompanyId: number, companies: Company[]) {
  const [companyId, setCompanyId] = useState<number>(activeCompanyId || companies[0]?.id || 0);
  const [role, setRole] = useState("Manager");
  const [assignedLocationId, setAssignedLocationId] = useState<number | undefined>();
  const [selectedLocationIds, setSelectedLocationIds] = useState<number[]>([]);
  const [locationCashAccounts, setLocationCashAccounts] = useState<Record<number, number | undefined>>({});
  const [posStation, setPosStation] = useState<number | undefined>();
  const [daybookEditDays, setDaybookEditDays] = useState(0);
  const [canSellNegativeStock, setCanSellNegativeStock] = useState(false);
  const [posViewOnly, setPosViewOnly] = useState(false);
  const [canAccessCustomers, setCanAccessCustomers] = useState(false);
  const [canDeleteRecords, setCanDeleteRecords] = useState(false);
  const [confirmPasswordOpen, setConfirmPasswordOpen] = useState(false);
  return {
    companyId,
    setCompanyId,
    role,
    setRole,
    assignedLocationId,
    setAssignedLocationId,
    selectedLocationIds,
    setSelectedLocationIds,
    locationCashAccounts,
    setLocationCashAccounts,
    posStation,
    setPosStation,
    daybookEditDays,
    setDaybookEditDays,
    canSellNegativeStock,
    setCanSellNegativeStock,
    posViewOnly,
    setPosViewOnly,
    canAccessCustomers,
    setCanAccessCustomers,
    canDeleteRecords,
    setCanDeleteRecords,
    confirmPasswordOpen,
    setConfirmPasswordOpen,
  };
}

function useRoleOptions(activeCompanyId: number, editingRole: InlineRoleEditorProps["editingRole"]) {
  const { data: permissionCatalog } = useQuery<{ createOnlyAssignable?: boolean }>({
    queryKey: ["/api/permissions-v2/catalog", activeCompanyId],
    enabled: activeCompanyId > 0,
    retry: false,
    staleTime: 0,
  });
  return permissionCatalog?.createOnlyAssignable === true || editingRole?.role === CREATE_ONLY_ROLE
    ? [...ROLE_OPTIONS, CREATE_ONLY_ROLE]
    : ROLE_OPTIONS;
}

function useRolePosLookups(companyId: number, isPOS: boolean) {
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path, { companyId }],
    queryFn: async () => {
      if (!companyId) return [];
      const res = await fetch(`/api/locations?companyId=${companyId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch locations");
      return res.json();
    },
    enabled: !!companyId && isPOS,
  });

  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.list.path, { companyId }],
    queryFn: async () => {
      if (!companyId) return [];
      const res = await fetch(`/api/ledger-accounts?companyId=${companyId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch ledger accounts");
      return res.json();
    },
    enabled: !!companyId && isPOS,
  });

  const cashAccounts = ledgerAccounts.filter((a) => a.accountType === "Cash");
  return { locations, cashAccounts };
}

/** Loads the role being edited into the form, or resets it for a new assignment. */
function useRoleFormSync(
  form: ReturnType<typeof useRoleFormState>,
  editingRole: InlineRoleEditorProps["editingRole"],
  activeCompanyId: number,
  companies: Company[]
) {
  const {
    setCompanyId,
    setRole,
    setAssignedLocationId,
    setSelectedLocationIds,
    setLocationCashAccounts,
    setPosStation,
    setPosViewOnly,
    setCanAccessCustomers,
    setDaybookEditDays,
    setCanSellNegativeStock,
    setCanDeleteRecords,
  } = form;
  useEffect(() => {
    const setters = {
      setCompanyId,
      setRole,
      setAssignedLocationId,
      setSelectedLocationIds,
      setLocationCashAccounts,
      setPosStation,
      setDaybookEditDays,
      setCanSellNegativeStock,
      setPosViewOnly,
      setCanAccessCustomers,
      setCanDeleteRecords,
    };
    if (editingRole) {
      applyEditingRole(editingRole, setters);
    } else {
      resetRoleForm(activeCompanyId || companies[0]?.id || 0, setters);
    }
    // The setters come from useState (stable); listing them does not change when this runs.
  }, [
    activeCompanyId,
    companies,
    editingRole,
    editingRole?.id,
    setCompanyId,
    setRole,
    setAssignedLocationId,
    setSelectedLocationIds,
    setLocationCashAccounts,
    setPosStation,
    setDaybookEditDays,
    setCanSellNegativeStock,
    setPosViewOnly,
    setCanAccessCustomers,
    setCanDeleteRecords,
  ]);
}

function useSaveRoleMutation(
  input: RoleSaveInput,
  { onSaved, toast }: { onSaved: () => void; toast: ReturnType<typeof useToast>["toast"] }
) {
  const { userId, isEditing } = input;
  return useMutation({
    mutationFn: () => saveRoleAssignment(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/users/${userId}/company-roles`] });
      void queryClient.invalidateQueries({ queryKey: [API.user.locationsBulk.path, userId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/my-locations"] });
      toast({ title: isEditing ? "Role updated" : "Role assigned" });
      onSaved();
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });
}

export function useInlineRoleEditorState({
  userId,
  companies,
  editingRole,
  onSaved,
}: Pick<InlineRoleEditorProps, "userId" | "companies" | "editingRole" | "onSaved">) {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { data: currentUser } = useQuery<{ role?: string; currentRole?: string }>({
    queryKey: [API.auth.me.path],
  });
  const isEditing = !!editingRole;
  const activeCompanyId = Number(selectedCompany?.id ?? 0);
  const isDeveloper = (currentUser?.currentRole ?? currentUser?.role) === "Developer";

  const form = useRoleFormState(activeCompanyId, companies);
  const { companyId, role, canDeleteRecords, setDaybookEditDays, setCanSellNegativeStock, setCanDeleteRecords } = form;
  const outsideActiveCompany = activeCompanyId > 0 && companyId !== activeCompanyId && !isDeveloper;

  const isPOS = hasRolePermission(role, "pos.terminal");
  const isTester = hasRolePermission(role, "restricted.erp_tester");
  const isCreateOnly = role === CREATE_ONLY_ROLE;
  const roleOptions = useRoleOptions(activeCompanyId, editingRole);
  const isDangerousSave =
    hasRolePermission(role, "company.admin") ||
    ((hasRolePermission(role, "company.manager") || isTester) && canDeleteRecords);

  const handleSave = () => {
    if (isDangerousSave) {
      form.setConfirmPasswordOpen(true);
    } else {
      saveMutation.mutate();
    }
  };

  const applyPreset = (values: RolePreset["values"]) => {
    if (values.daybookEditDays !== undefined) setDaybookEditDays(values.daybookEditDays);
    if (values.canSellNegativeStock !== undefined) setCanSellNegativeStock(values.canSellNegativeStock);
    if (values.canDeleteRecords !== undefined) setCanDeleteRecords(values.canDeleteRecords);
  };

  const activePresets = ROLE_PRESETS[role] ?? [];

  useRoleFormSync(form, editingRole, activeCompanyId, companies);

  const { locations, cashAccounts } = useRolePosLookups(companyId, isPOS);

  const { assignedLocationId, ...formFields } = form;
  const saveMutation = useSaveRoleMutation(
    { ...formFields, assignedLocationId, userId, editingRole, isEditing, isPOS, isTester, isCreateOnly, locations },
    { onSaved, toast }
  );
  return {
    ...formFields,
    isEditing,
    outsideActiveCompany,
    isPOS,
    isTester,
    isCreateOnly,
    roleOptions,
    handleSave,
    applyPreset,
    activePresets,
    locations,
    cashAccounts,
    saveMutation,
  };
}
