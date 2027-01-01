// Extracted from ./OffloadDialogModel.ts
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAppDate } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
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

const offloadSchema = z.object({
  locationId: z.number().nullable(),
  offloadDate: z.string(),
  duties: z.string(),
  dutiesAccountId: z.string(),
  transportFees: z.string(),
  transportAccountId: z.string(),
  additionalCharges: z.custom<AdditionalCharge[]>(),
  spDutiesAmount: z.string(),
  spDutiesMethod: z.enum(["prepaid_expenses", "parent_agent"]),
  spDutiesAgentId: z.string(),
  spTransportAmount: z.string(),
  spTransportMethod: z.enum(["prepaid_expenses", "parent_agent"]),
  spTransportAgentId: z.string(),
  correctionAction: z.enum(["replace", "reverse"]),
  localChargeEvidence: z.string(),
  confirmedLocalChargeCorrection: z.boolean(),
});

const emptyOffload = (): z.input<typeof offloadSchema> => ({
  locationId: null,
  offloadDate: getAppDate(),
  duties: "0",
  dutiesAccountId: "",
  transportFees: "0",
  transportAccountId: "",
  additionalCharges: [],
  spDutiesAmount: "",
  spDutiesMethod: "prepaid_expenses",
  spDutiesAgentId: "",
  spTransportAmount: "",
  spTransportMethod: "prepaid_expenses",
  spTransportAgentId: "",
  correctionAction: "replace",
  localChargeEvidence: "",
  confirmedLocalChargeCorrection: false,
});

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
  const { selectedCompany } = useCompany();
  const isSpCompany = selectedCompany?.companyType === "supplier_partner";

  // ── Shared state ──────────────────────────────────────────────────────────
  const form = useFormDialogForm(offloadSchema, emptyOffload());
  const [locationId, setLocationId] = useFormDialogValue(form, "locationId");
  const [offloadDate, setOffloadDate] = useFormDialogValue(form, "offloadDate");

  // ── ERP-only state ────────────────────────────────────────────────────────
  const [duties, setDuties] = useFormDialogValue(form, "duties");
  const [dutiesAccountId, setDutiesAccountId] = useFormDialogValue(form, "dutiesAccountId");
  const [transportFees, setTransportFees] = useFormDialogValue(form, "transportFees");
  const [transportAccountId, setTransportAccountId] = useFormDialogValue(form, "transportAccountId");
  const [additionalCharges, setAdditionalCharges] = useFormDialogValue(form, "additionalCharges");

  // ── SP-mode state ─────────────────────────────────────────────────────────
  const [spDutiesAmount, setSpDutiesAmount] = useFormDialogValue(form, "spDutiesAmount");
  const [spDutiesMethod, setSpDutiesMethod] = useFormDialogValue(form, "spDutiesMethod");
  const [spDutiesAgentId, setSpDutiesAgentId] = useFormDialogValue(form, "spDutiesAgentId");
  const [spTransportAmount, setSpTransportAmount] = useFormDialogValue(form, "spTransportAmount");
  const [spTransportMethod, setSpTransportMethod] = useFormDialogValue(form, "spTransportMethod");
  const [spTransportAgentId, setSpTransportAgentId] = useFormDialogValue(form, "spTransportAgentId");

  // Reset all form state whenever the dialog opens or targets a new container
  useEffect(() => {
    if (!open) return;
    form.reset(emptyOffload());
  }, [open, containerId, form]);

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
    form,
    recordChanges,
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
