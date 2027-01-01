/** A shared freight or handling invoice: choose the purchases, preview the split, confirm it. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import {
  BASE,
  invalidateLinkedTradeLists,
  json,
  key,
  toCents,
  today,
  type AllocationPreview,
} from "./useLinkedTradesEditorContentStateHelpers";
import { intercompanyText } from "@/i18n/catalog/intercompany";
import { refreshLists } from "@/lib/refreshGroups";

interface SharedInvoiceDraft {
  proposal: AllocationPreview;
  /** Amounts as shown and possibly corrected, by purchase. */
  manual: Record<number, string>;
  invoiceKey: string;
  chargeType: string;
  freightCreditor: string;
  face: string;
  invoiceEvidence: string;
  chargeDate: string;
}

async function confirmSharedInvoice(companyId: number, draft: SharedInvoiceDraft): Promise<{ invoiceId: number }> {
  const response = await apiRequest("POST", BASE + "/shared-charges/confirm", {
    sourceCompanyId: companyId,
    invoiceKey: draft.invoiceKey.trim(),
    chargeType: draft.chargeType,
    ...(draft.chargeType === "freight" && draft.freightCreditor !== "default"
      ? { creditorAccountId: Number(draft.freightCreditor) }
      : {}),
    faceAmount: draft.face,
    evidenceReference: draft.invoiceEvidence.trim(),
    postingDate: draft.chargeDate,
    reason: "Confirm documented shared invoice " + draft.invoiceKey,
    requestKey: key(),
    allocations: draft.proposal.allocations.map((a) => ({
      tradeId: a.tradeId,
      expectedVersion: a.expectedVersion,
      amount: draft.manual[a.tradeId] || "0",
    })),
  });
  return response.json();
}

/** The landed cost of the containers changed, so everything that shows it reloads. */
function refreshCostViews() {
  refreshLists([
    {
      predicate: (query) =>
        typeof query.queryKey[0] === "string" &&
        /^\/api\/(containers|purchase-orders|ledger-accounts|suppliers|daybook|vouchers)(\/|\?|$)/.test(
          query.queryKey[0]
        ),
    },
  ]);
}

/** The invoice's own facts, as typed: number, evidence, date, amount, charge type and who is owed. */
function useInvoiceFacts(companyId: number, canChooseCreditor: boolean) {
  const [chargeDate, setChargeDate] = useState(today);
  const [invoiceKey, setInvoiceKey] = useState("");
  const [invoiceEvidence, setInvoiceEvidence] = useState("");
  const [chargeType, setChargeType] = useState("freight");
  const [freightCreditor, setFreightCreditor] = useState("default");
  const [face, setFace] = useState("");
  const creditorAccounts = useQuery<
    Array<{ id: number; code: string; name: string; accountType: string; active: boolean }>
  >({
    queryKey: companyQueryKey(API.ledgerAccounts.picker.path, companyId),
    queryFn: () => json(API.ledgerAccounts.picker.path),
    enabled: companyId > 0 && canChooseCreditor,
  });
  return {
    typed: { chargeDate, chargeType, face, freightCreditor, invoiceEvidence, invoiceKey },
    setters: {
      setChargeDate,
      setChargeType,
      setFace,
      setFreightCreditor,
      setInvoiceEvidence,
      setInvoiceKey,
    },
    creditorAccounts,
  };
}

export function useSharedInvoiceConfirmation({
  companyId,
  canChooseCreditor,
  scopedTradeId,
  scopeKey,
  onConfirmed,
}: {
  companyId: number;
  canChooseCreditor: boolean;
  /** The one purchase of the container shown, chosen by default. */
  scopedTradeId: number | undefined;
  /** Changes with the company or container shown; the draft invoice belongs to one scope. */
  scopeKey: string;
  onConfirmed: (invoiceId: number) => void;
}) {
  const { typed, setters, creditorAccounts } = useInvoiceFacts(companyId, canChooseCreditor);
  const { setFreightCreditor } = setters;
  const [chosen, setChosen] = useState<number[]>([]);
  const [proposal, setProposal] = useState<AllocationPreview | null>(null);
  const [manual, setManual] = useState<Record<number, string>>({});
  useEffect(() => {
    setFreightCreditor("default");
    setChosen([]);
    setProposal(null);
  }, [scopeKey, setFreightCreditor]);
  useEffect(() => {
    if (scopedTradeId !== undefined) setChosen((previous) => (previous.length ? previous : [scopedTradeId]));
  }, [scopeKey, scopedTradeId]);

  const previewMutation = useSaveAction({
    mutationFn: async () => requestPreview(companyId, chosen, typed.face),
    success: {
      title: intercompanyText("intercompany.proposedAllocationReady"),
      description: intercompanyText("intercompany.reviewAndConfirmThese"),
    },
    onSaved: (data) => {
      setProposal(data);
      setManual(Object.fromEntries(data.allocations.map((a) => [a.tradeId, a.suggestedAmount])));
    },
    errorTitle: intercompanyText("intercompany.allocationNotAvailable"),
  });
  const confirmMutation = useSaveAction({
    mutationFn: () => {
      if (!proposal) return Promise.reject(new Error(intercompanyText("intercompany.previewTheAllocationsFirst")));
      return confirmSharedInvoice(companyId, { ...typed, proposal, manual });
    },
    success: {
      title: intercompanyText("intercompany.sharedInvoiceConfirmed"),
      description: intercompanyText("intercompany.everyAffectedLinkedPo"),
    },
    onSaved: (data) => {
      onConfirmed(data.invoiceId);
      setProposal(null);
      invalidateLinkedTradeLists(companyId);
      refreshCostViews();
    },
    errorTitle: intercompanyText("intercompany.confirmationRefused"),
  });
  const proposedTotal = proposal ? proposal.allocations.reduce((s, a) => s + toCents(manual[a.tradeId] || "0"), 0) : 0;
  return {
    ...typed,
    ...setters,
    chosen,
    confirmMutation,
    creditorAccounts,
    manual,
    previewMutation,
    proposal,
    proposedTotal,
    setChosen,
    setManual,
    setProposal,
  };
}

async function requestPreview(companyId: number, chosen: number[], face: string) {
  const response = await apiRequest("POST", BASE + "/shared-charges/preview", {
    sourceCompanyId: companyId,
    tradeIds: chosen,
    amount: face,
  });
  return response.json() as Promise<AllocationPreview>;
}
