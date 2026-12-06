// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCompany } from "@/contexts/CompanyContext";
import type { InsuranceMember } from "./factoryinsurance/types";
import { useInsuranceDialogs } from "./factoryinsurance/useInsuranceDialogs";
import { useInsuranceExtraCharges } from "./factoryinsurance/useInsuranceExtraCharges";
import { formatUsd } from "@/lib/moneyDisplay";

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
    queryKey: ["/api/insurance/members", selectedCompany?.id, includeInactive],
    queryFn: async () => {
      const params = new URLSearchParams({ includeInactive: String(includeInactive) });
      const res = await fetch(`/api/insurance/members?${params}`, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Failed to load members (${res.status})`);
      }
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const toggleMutation = useMutation({
    mutationFn: async (member: InsuranceMember) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("PATCH", `/api/insurance/members/${member.id}/toggle`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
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
      queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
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
        description: (
          <span>
            {data.membersCount} member(s) · Total {formatUsd(parseFloat(data.totalAmount), 2)}{" "}
            <button className="underline font-medium ml-1" onClick={() => navigate("/factory/daybook")}>
              View in Daybook
            </button>
          </span>
        ),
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

  const stats = useMemo(() => {
    const active = members.filter((m) => m.active);
    const inactive = members.filter((m) => !m.active);
    const totalAmount = active.reduce((s, m) => s + parseFloat(m.amount || "0"), 0);
    return { total: members.length, active: active.length, inactive: inactive.length, totalAmount };
  }, [members]);
  const canClearInsurance = selectedCompany?.role === "Admin" || selectedCompany?.role === "Developer";
  return {
    ...dialogs,
    ...extraCharges,
    canClearInsurance,
    deleteMutation,
    filteredMembers,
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
