import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { searchAny } from "@shared/searchNormalization";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { getQueryFn, apiRequest, queryClient } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCompany } from "@/contexts/CompanyContext";
import type { InsuranceMember } from "../factoryinsurance/types";
import { useInsuranceDialogs } from "../factoryinsurance/useInsuranceDialogs";
import { useInsuranceExtraCharges } from "../factoryinsurance/useInsuranceExtraCharges";
import { formatUsd } from "@/lib/moneyDisplay";

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const memberColumns = defineLoadedTableColumns(
  ["name", "position", "startDate", "status"] as const,
  { name: "Name", position: "Position", startDate: "Start Date", status: "Status" },
  { name: "text", position: "text", startDate: "date", status: "text" },
  {
    name: (r: InsuranceMember) => r.name,
    position: (r: InsuranceMember) => r.positionWorking,
    startDate: (r: InsuranceMember) => day(r.startDate),
    status: (r: InsuranceMember) => (r.active ? "Active" : "Inactive"),
  }
);

function insuranceMemberStats(members: InsuranceMember[]) {
  const active = members.filter((m) => m.active);
  const inactive = members.filter((m) => !m.active);
  const totalAmount = active.reduce((s, m) => s + parseFloat(m.amount || "0"), 0);
  return { total: members.length, active: active.length, inactive: inactive.length, totalAmount };
}

function GeneratedInsuranceSummary({
  data,
  onViewDaybook,
}: {
  data: { membersCount: number; totalAmount: string };
  onViewDaybook: () => void;
}) {
  return (
    <span>
      {data.membersCount} member(s) · Total {formatUsd(parseFloat(data.totalAmount), 2)}{" "}
      <button className="underline font-medium ms-1" onClick={onViewDaybook}>
        View in Daybook
      </button>
    </span>
  );
}

export function useFactoryInsuranceState() {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();

  const [includeInactive, setIncludeInactive] = useState(false);
  const [search, setSearch] = useState("");
  const dialogs = useInsuranceDialogs();
  const extraCharges = useInsuranceExtraCharges(recordChanges, toast);
  const { genMonth, genYear, setShowGenDialog, setDeleteMember } = dialogs;

  const {
    data: members = [],
    isLoading,
    isError,
    error: membersError,
  } = useQuery<InsuranceMember[]>({
    queryKey: ["/api/insurance/members", selectedCompany?.id, includeInactive, selectedCompany?.role],
    placeholderData: () => undefined,
    enabled: !!selectedCompany,
    queryFn: (context) =>
      getQueryFn<InsuranceMember[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/insurance/members?includeInactive=${includeInactive}`],
      }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const toggleMutation = useMutation({
    mutationFn: async (member: InsuranceMember) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("PATCH", `/api/insurance/members/${member.id}/toggle`, {});
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
      toast({ title: "Status updated" });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Failed", description: e.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("DELETE", `/api/insurance/members/${id}`, undefined);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
      toast({ title: "Member deleted" });
      setDeleteMember(null);
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Failed to delete", description: e.message, variant: "destructive" });
    },
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", "/api/insurance/generate", {
        month: genMonth,
        year: genYear,
      });
      return res.json();
    },
    onSuccess: (data) => {
      setShowGenDialog(false);
      toast({
        title: `Insurance entries posted — ${data.period}`,
        description: <GeneratedInsuranceSummary data={data} onViewDaybook={() => navigate("/factory/daybook")} />,
      });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Generation failed", description: e.message, variant: "destructive" });
    },
  });

  const filteredMembers = useMemo(() => {
    if (!search.trim()) return members;
    return members.filter((m) => searchAny(search, m.name, m.nationality, m.positionWorking));
  }, [members, search]);

  const columnRules = useToolbarColumnRules(
    isLoading || isError ? [] : filteredMembers,
    memberColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, includeInactive, search, isLoading, isError]),
    "insurance-members",
    "Insurance member filters"
  );
  const stats = useMemo(() => insuranceMemberStats(members), [members]);
  const canClearInsurance = hasRolePermission(selectedCompany?.role, "system.admin");
  return {
    ...dialogs,
    ...extraCharges,
    canClearInsurance,
    deleteMutation,
    filteredMembers,
    visibleMembers: columnRules.filteredRows,
    columnRules,
    formatDisplayDate,
    generateMutation,
    includeInactive,
    isError,
    isLoading,
    members,
    membersError,
    recordChanges,
    search,
    selectedCompany,
    setIncludeInactive,
    setSearch,
    stats,
    toggleMutation,
  };
}
