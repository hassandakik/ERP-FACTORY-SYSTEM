import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { API } from "@/lib/api/endpoints";
import { useCompany } from "@/contexts/CompanyContext";
import { useSackReviewApproval } from "./useSackReviewGuard";
import { canUseSackFactory, useSackOperatorAccess } from "./useSackOperatorAccess";
import { useExternalSackDraft } from "./ExternalSackReceiptFields";
import { base, useSackIntakeQueries } from "./useSackIntakeQueries";
import { useSackIntakePosting } from "./useSackIntakePosting";
import { validSackInvoiceBatch, type SackInvoiceBatch } from "./retailSackCommercialInvoice";
import { retailText } from "@/i18n/catalog/retail";
type Access = ReturnType<typeof useSackOperatorAccess>;
type Queries = ReturnType<typeof useSackIntakeQueries>;
const freshKey = () => `sack-intake-${crypto.randomUUID()}`;

function useSackDraft(
  companyId: number,
  active: boolean,
  saved: (operationId: number) => void,
  setError: (message: string) => void
) {
  const [source, setSource] = useState<"external" | "factory">("factory");
  const external = useExternalSackDraft();
  const [key, setKey] = useState(freshKey);
  const [invoiceBatch, setInvoiceBatch] = useState<SackInvoiceBatch | null>(null);
  const [importNotice, setImportNotice] = useState("");
  const save = useMutation<{ operationId: number; count?: number }>({
    mutationFn: async () => {
      if (!active) throw new Error(retailText("retail.companyChangedReopenSack"));
      if (source !== "external") throw new Error(retailText("retail.invoiceImport.factoryScope"));
      const payload = invoiceBatch
        ? {
            sourceType: "external_invoice",
            idempotencyKey: key,
            supplierId: Number(external.fields.supplier),
            locationId: Number(external.fields.location),
            invoiceReference: invoiceBatch.invoice.reference,
            invoiceDate: invoiceBatch.invoice.date,
            subtotalCents: Math.round(invoiceBatch.invoice.subtotal * 100),
            chargesCents: Math.round(invoiceBatch.invoice.charges * 100),
            totalCents: Math.round(invoiceBatch.invoice.total * 100),
            sacks: invoiceBatch.sacks.map(({ allocatedCents: _allocatedCents, ...sack }) => sack),
          }
        : external.payload(key);
      return (await apiRequest("POST", base, payload)).json();
    },
    onSuccess: (result) => {
      setError("");
      if (result.count) {
        setImportNotice(retailText("retail.sacksSavedNewInvoice", { count: String(result.count) }));
        void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
        void invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId);
        void invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId);
      } else {
        setImportNotice("");
      }
      setInvoiceBatch(null);
      saved(result.operationId);
      setKey(freshKey());
      external.saved();
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] });
    },
    onError: (e) => setError(e.message),
  });

  return {
    source,
    setSource,
    external,
    save,
    invoiceBatch,
    setInvoiceBatch,
    importNotice,
  };
}
function useSackReceiptAccess(companyId: number, access: Access, detail: Queries["detail"]) {
  const { companies } = useCompany();
  const factory = companies.find((c) => c.id === detail.data?.factoryCompanyId);
  const canPostReceipt = access.postReceipt && (detail.data?.sourceType !== "factory" || canUseSackFactory(factory));
  const canReverse =
    access.financialApproval && (detail.data?.sourceType !== "factory" || canUseSackFactory(factory, true));
  const postingReviewIsCurrent = useSackReviewApproval(
    companyId,
    canPostReceipt && !detail.isError,
    detail.data,
    detail.isFetching
  );
  const reversalReviewIsCurrent = useSackReviewApproval(
    companyId,
    canReverse && !detail.isError,
    detail.data,
    detail.isFetching
  );
  const reviewIsCurrent = useSackReviewApproval(
    companyId,
    access.intake && !detail.isError,
    detail.data,
    detail.isFetching
  );

  return {
    factory,
    canPostReceipt,
    canReverse,
    postingReviewIsCurrent,
    reversalReviewIsCurrent,
    reviewIsCurrent,
    companies,
  };
}
export function useSackManagement(companyId: number, access: Access) {
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [contentsBusy, setContentsBusy] = useState(false);
  const [offloadSack, setOffloadSack] = useState<number | null>(null);
  const active = access.intake;

  const queries = useSackIntakeQueries(companyId, active, selected);
  const permissions = useSackReceiptAccess(companyId, access, queries.detail);
  const draft = useSackDraft(
    companyId,
    active,
    (id) => {
      queries.setPage(1);
      setSelected(id);
    },
    setError
  );
  const posting = useSackIntakePosting({ companyId, active, selected, setError, ...permissions });
  const valid =
    active &&
    draft.source === "external" &&
    (draft.invoiceBatch
      ? access.postReceipt &&
        Boolean(
          draft.external.fields.supplier && draft.external.fields.location && validSackInvoiceBatch(draft.invoiceBatch)
        )
      : draft.external.ready);
  const postingBusy = [draft.save, posting.discard, posting.confirm, posting.reverse].some(
    (mutation) => mutation.isPending
  );
  const busy = postingBusy || contentsBusy || offloadSack !== null;
  return {
    companyId,
    access,
    active,
    selected,
    setSelected,
    error,
    contentsBusy,
    setContentsBusy,
    offloadSack,
    setOffloadSack,
    ...queries,
    ...permissions,
    ...draft,
    ...posting,
    valid,
    postingBusy,
    busy,
    disabled: busy || !active,
  };
}
export type SackManagementModel = ReturnType<typeof useSackManagement>;
