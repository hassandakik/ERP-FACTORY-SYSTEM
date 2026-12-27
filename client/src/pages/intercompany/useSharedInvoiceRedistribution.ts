/** A confirmed shared invoice: find it, redistribute it, or let someone else edit it. */
import { useEffect, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest } from "@/lib/queryClient";
import {
  BASE,
  invalidateLinkedTradeLists,
  json,
  key,
  toCents,
  type InvoiceDetail,
} from "./useLinkedTradesEditorContentStateHelpers";
import { intercompanyText } from "@/i18n/catalog/intercompany";

/** Which confirmed invoice is open, and the number typed to find one. */
export function useSharedInvoiceLookup(scopeKey: string) {
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [lookupId, setLookupId] = useState<number | null>(null);
  useEffect(() => {
    setLookupId(null);
    setInvoiceNumber("");
  }, [scopeKey]);
  return { invoiceNumber, lookupId, setInvoiceNumber, setLookupId };
}

export function useSharedInvoiceRedistribution({
  companyId,
  lookupId,
  chargeDate,
  scopeKey,
}: {
  companyId: number;
  lookupId: number | null;
  chargeDate: string;
  scopeKey: string;
}) {
  const [newAmounts, setNewAmounts] = useState<Record<number, string>>({});
  const [chargeReason, setChargeReason] = useState("Reallocate verified shared freight invoice");
  const [grantee, setGrantee] = useState("");
  const [grantRelation, setGrantRelation] = useState("");
  const [grantScope, setGrantScope] = useState<"invoice" | "relationship">("invoice");
  useEffect(() => setGrantee(""), [scopeKey]);

  const invoiceKey = companyQueryKey(BASE + "/shared-charges/" + lookupId, companyId);
  const invoice = useQuery<InvoiceDetail>({
    queryKey: invoiceKey,
    enabled: companyId > 0 && lookupId != null,
    queryFn: () => json(BASE + "/shared-charges/" + lookupId),
    retry: false,
  });
  useEffect(() => {
    if (invoice.data) setNewAmounts(Object.fromEntries(invoice.data.allocations.map((a) => [a.tradeId, a.amount])));
  }, [invoice.data]);

  const reallocateMutation = useSaveAction({
    mutationFn: async () => sendReallocate(invoice, newAmounts, chargeDate, chargeReason),
    invalidate: [invoiceKey],
    success: {
      title: intercompanyText("intercompany.confirmedAllocationUpdated"),
      description: intercompanyText("intercompany.originalInvoiceAmountWas"),
    },
    onSaved: () => {
      invalidateLinkedTradeLists(companyId);
    },
    errorTitle: intercompanyText("intercompany.redistributionRefused"),
  });
  const grantMutation = useSaveAction({
    mutationFn: async () => sendGrant(invoice, grantee, grantRelation, grantScope),
    success: intercompanyText("intercompany.sharedChargeEditorPermission"),
    errorTitle: intercompanyText("intercompany.permissionNotGranted"),
  });
  const reallocatedTotal = invoice.data
    ? invoice.data.allocations.reduce((s, a) => s + toCents(newAmounts[a.tradeId] ?? a.amount), 0)
    : 0;
  return {
    chargeReason,
    grantMutation,
    grantRelation,
    grantScope,
    grantee,
    invoice,
    newAmounts,
    reallocateMutation,
    reallocatedTotal,
    setChargeReason,
    setGrantRelation,
    setGrantScope,
    setGrantee,
    setNewAmounts,
  };
}

async function sendGrant(
  invoice: UseQueryResult<InvoiceDetail, Error>,
  grantee: string,
  grantRelation: string,
  grantScope: string
) {
  if (!invoice.data) throw new Error(intercompanyText("intercompany.loadAnInvoiceFirst"));
  const response = await apiRequest("POST", BASE + "/shared-charge-grants", {
    userId: grantee.trim(),
    relationshipId: Number(grantRelation),
    scope: grantScope,
    ...(grantScope === "invoice" ? { invoiceKey: invoice.data.externalInvoiceKey } : {}),
  });
  return response.json();
}

async function sendReallocate(
  invoice: UseQueryResult<InvoiceDetail, Error>,
  newAmounts: Record<number, string>,
  chargeDate: string,
  chargeReason: string
) {
  if (!invoice.data) throw new Error(intercompanyText("intercompany.loadAnInvoiceTo"));
  const allocations = invoice.data.allocations.map((a) => ({
    tradeId: a.tradeId,
    expectedVersion: a.expectedVersion,
    amount: newAmounts[a.tradeId] ?? a.amount,
  }));
  const response = await apiRequest("PATCH", BASE + "/shared-charges/" + invoice.data.invoiceId, {
    expectedInvoiceVersion: invoice.data.version,
    postingDate: chargeDate,
    requestKey: key(),
    reason: chargeReason.trim(),
    allocations,
  });
  return response.json();
}
