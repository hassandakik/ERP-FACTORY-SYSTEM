// Extracted from ./useFactoryInvoiceDetailState.ts to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { OrderDetail } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type ProformaPriceLine = { articleCode: string; pricePerBale: string };
type ProformaSummary = { id: number; name: string; lineCount: number; lines?: ProformaPriceLine[] };

interface DispatchBatchSummary {
  batch: { id: number; batchNumber: string; batchDate: string; status: string; currency: string };
  customerName: string | null;
  proforma: { id: number; name: string } | null;
  rides: { id: number; rideNumber: number; status: string; baleCount: number | string; totalWeightKg: string }[];
  totals: { totalBales: number; totalWeightKg: string; grandTotal: string };
}

/** Proforma list/detail and dispatch-batch lookups for the factory invoice detail page. */
export function useFactoryInvoiceDetailLookups({
  order,
  showProformaDialog,
  selectedProformaId,
}: {
  order: OrderDetail | undefined;
  showProformaDialog: boolean;
  selectedProformaId: string;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();

  const { data: proformas = [] } = useQuery<ProformaSummary[]>({
    queryKey: companyQueryKey("/api/factory/customer-proformas", selectedCompany?.id, order?.customerId, "summary"),
    queryFn: async () => {
      if (!order?.customerId) return [];
      const res = await fetch(`/api/factory/customer-proformas?customerId=${order.customerId}&profile=summary`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-sales.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!order?.customerId && showProformaDialog && Boolean(selectedCompany?.id),
    staleTime: 5 * 60_000,
  });

  const { data: selectedProforma } = useQuery<ProformaSummary>({
    queryKey: companyQueryKey("/api/factory/customer-proformas", selectedCompany?.id, selectedProformaId, "detail"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-proformas/${selectedProformaId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(res.statusText || String(res.status));
      return res.json();
    },
    enabled: showProformaDialog && !!selectedProformaId && Boolean(selectedCompany?.id),
    staleTime: 60_000,
  });

  const { data: dispatchBatch } = useQuery<DispatchBatchSummary>({
    queryKey: companyQueryKey("/api/factory/dispatch-batches", selectedCompany?.id, order?.dispatchBatchId),
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${defined(order, "invoice order").dispatchBatchId}`, {
        credentials: "include",
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!order?.dispatchBatchId && Boolean(selectedCompany?.id),
  });

  return { proformas, selectedProforma, dispatchBatch };
}
