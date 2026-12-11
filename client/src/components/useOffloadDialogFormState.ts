// Extracted from ./OffloadDialogModel.ts
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAppDate } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import type { Location } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import type {
  AdditionalCharge,
  LedgerAccountOption,
  SpSetupStatusData,
  ParentAgentOption,
  ContainerOffloadData,
} from "./offloadDialogTypes";
import type { OffloadDialogProps } from "./OffloadDialog";
import { API } from "@/lib/api/endpoints";

export function useOffloadDialogFormState(
  open: {
    open: OffloadDialogProps["open"];
    onOpenChange: OffloadDialogProps["onOpenChange"];
    containerId: OffloadDialogProps["containerId"];
    containerNumber: OffloadDialogProps["containerNumber"];
    totalBales: OffloadDialogProps["totalBales"];
  }["open"],
  containerId: {
    open: OffloadDialogProps["open"];
    onOpenChange: OffloadDialogProps["onOpenChange"];
    containerId: OffloadDialogProps["containerId"];
    containerNumber: OffloadDialogProps["containerNumber"];
    totalBales: OffloadDialogProps["totalBales"];
  }["containerId"]
) {
  // Offloading posts against an existing container; read-only roles never do it.
  const recordChanges = useExistingRecordChangeAccess();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const isSpCompany = selectedCompany?.companyType === "supplier_partner";

  // ── Shared state ──────────────────────────────────────────────────────────
  const [locationId, setLocationId] = useState<number | null>(null);
  const [offloadDate, setOffloadDate] = useState(getAppDate());

  // ── ERP-only state ────────────────────────────────────────────────────────
  const [duties, setDuties] = useState("0");
  const [dutiesAccountId, setDutiesAccountId] = useState("");
  const [transportFees, setTransportFees] = useState("0");
  const [transportAccountId, setTransportAccountId] = useState("");
  const [additionalCharges, setAdditionalCharges] = useState<AdditionalCharge[]>([]);

  // ── SP-mode state ─────────────────────────────────────────────────────────
  const [spDutiesAmount, setSpDutiesAmount] = useState("");
  const [spDutiesMethod, setSpDutiesMethod] = useState<"prepaid_expenses" | "parent_agent">("prepaid_expenses");
  const [spDutiesAgentId, setSpDutiesAgentId] = useState("");
  const [spTransportAmount, setSpTransportAmount] = useState("");
  const [spTransportMethod, setSpTransportMethod] = useState<"prepaid_expenses" | "parent_agent">("prepaid_expenses");
  const [spTransportAgentId, setSpTransportAgentId] = useState("");

  // Reset all form state whenever the dialog opens or targets a new container
  useEffect(() => {
    if (!open) return;
    setLocationId(null);
    setOffloadDate(getAppDate());
    // ERP fields
    setDuties("0");
    setDutiesAccountId("");
    setTransportFees("0");
    setTransportAccountId("");
    setAdditionalCharges([]);
    // SP fields
    setSpDutiesAmount("");
    setSpDutiesMethod("prepaid_expenses");
    setSpDutiesAgentId("");
    setSpTransportAmount("");
    setSpTransportMethod("prepaid_expenses");
    setSpTransportAgentId("");
  }, [open, containerId]);

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const { data: ledgerAccounts = [] } = useQuery<LedgerAccountOption[]>({
    queryKey: [API.ledgerAccounts.picker.path],
    enabled: open && !isSpCompany,
  });

  const { data: spStatusData } = useQuery<SpSetupStatusData>({
    queryKey: ["/api/sp/setup/status"],
    enabled: open && isSpCompany,
  });

  const { data: parentAgents = [] } = useQuery<ParentAgentOption[]>({
    queryKey: ["/api/sp/parent-agents"],
    enabled: open && isSpCompany,
  });

  const { data: containerData } = useQuery<ContainerOffloadData>({
    queryKey: [`/api/containers/${containerId}`],
    enabled: open && !!containerId,
  });
  return {
    recordChanges,
    setLocation,
    toast,
    isSpCompany,
    locationId,
    setLocationId,
    offloadDate,
    setOffloadDate,
    duties,
    setDuties,
    dutiesAccountId,
    setDutiesAccountId,
    transportFees,
    setTransportFees,
    transportAccountId,
    setTransportAccountId,
    additionalCharges,
    setAdditionalCharges,
    spDutiesAmount,
    setSpDutiesAmount,
    spDutiesMethod,
    setSpDutiesMethod,
    spDutiesAgentId,
    setSpDutiesAgentId,
    spTransportAmount,
    setSpTransportAmount,
    spTransportMethod,
    setSpTransportMethod,
    spTransportAgentId,
    setSpTransportAgentId,
    locations,
    ledgerAccounts,
    spStatusData,
    parentAgents,
    containerData,
  };
}
