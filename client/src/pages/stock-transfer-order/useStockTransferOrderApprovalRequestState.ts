// Extracted from ./StockTransferOrderApprovalRequestPanel.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import type { StockTransferOrderWaSettings } from "../settings/StockTransferOrderApprovalSettings";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";
import { useSaveAction } from "@/hooks/use-save-action";

export type Model = ReturnType<typeof useStockTransferOrderModel>;

type EligibleOrder = { transferId: number; voucherNumber: string; pendingRevisions: number; reserved: boolean };

type Delivery = {
  recipientKind: "approval_group" | "destination";
  status: "pending" | "sending" | "accepted" | "failed" | "uncertain" | "verified";
  attemptCount: number;
  acceptedAt: string | null;
  lastError: string | null;
};

type Batch = {
  id: number;
  batchKey: string;
  destinationName: string;
  orderCount: number;
  revisionCount: number;
  status: string;
  requestedAt: string | null;
  reviewedAt: string | null;
  reviewedByPhone: string | null;
  deliveries?: Delivery[];
};

type RequestOutcome = {
  ok: boolean;
  uncertain?: boolean;
  batchId: number;
  batchKey?: string;
  orders?: number;
  revisions?: number;
  message: string;
};

const base = "/api/stock-transfer-order/wa-approval";

export function useStockTransferOrderApprovalRequestState(
  open: { model: Model; open: boolean }["open"],
  model: { model: Model; open: boolean }["model"]
) {
  const { selectedCompany } = useCompany();
  const [destinationId, setDestinationId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [legacyIds, setLegacyIds] = useState<number[]>([]);
  const [reviewBatchId, setReviewBatchId] = useState<number | null>(null);
  const autoSelected = useRef<number | null>(null);
  const destinationSeededForCompany = useRef<number | null>(null);
  const [result, setResult] = useState<RequestOutcome | null>(null);

  const config = useQuery<StockTransferOrderWaSettings>({
    queryKey: [base + "/settings", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", base + "/settings")).json(),
    enabled: open && !!selectedCompany?.id,
  });
  const mainConnection = useQuery<{ state: string }>({
    queryKey: ["/api/whatsapp/instance-state/main", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", "/api/whatsapp/instance-state/main")).json(),
    enabled: open && !!selectedCompany?.id && !!config.data?.connected,
    staleTime: 15_000,
    retry: false,
  });
  useEffect(() => {
    if (!open) {
      destinationSeededForCompany.current = null;
      return;
    }
    if (destinationSeededForCompany.current === selectedCompany?.id) return;
    if (model.destinationLocationId && config.data?.destinations.some((d) => d.id === model.destinationLocationId)) {
      setDestinationId(model.destinationLocationId);
      destinationSeededForCompany.current = selectedCompany?.id ?? null;
    }
  }, [open, model.destinationLocationId, config.data, selectedCompany?.id]);

  const eligible = useQuery<{ orders: EligibleOrder[] }>({
    queryKey: [base + "/eligible", selectedCompany?.id, destinationId],
    queryFn: async () => (await apiRequest("GET", base + "/eligible?destinationId=" + destinationId)).json(),
    enabled: open && !!selectedCompany?.id && !!destinationId,
    refetchInterval: open ? 10_000 : false,
  });
  const legacy = useQuery<{ orders: EligibleOrder[] }>({
    queryKey: [base + "/legacy", selectedCompany?.id, destinationId],
    queryFn: async () => (await apiRequest("GET", base + "/legacy?destinationId=" + destinationId)).json(),
    enabled: open && !!selectedCompany?.id && !!destinationId && !!config.data?.canConfigure,
  });
  const recent = useQuery<{ batches: Batch[] }>({
    queryKey: [base + "/recent", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", base + "/recent")).json(),
    enabled: open && !!selectedCompany?.id,
    // Show DONE -> approved / DECLINE -> declined without re-opening the dialog.
    refetchInterval: open ? 5_000 : false,
  });
  useEffect(() => {
    const currentTransferId = model.existingTransfer?.id;
    if (!currentTransferId || !eligible.data || autoSelected.current === currentTransferId) return;
    if (eligible.data.orders.some((order) => order.transferId === currentTransferId && !order.reserved)) {
      autoSelected.current = currentTransferId;
      setSelectedIds((previous) =>
        previous.includes(currentTransferId) ? previous : [...previous, currentTransferId]
      );
    }
  }, [model.existingTransfer?.id, eligible.data]);

  const available = useMemo(() => (eligible.data?.orders || []).filter((o) => !o.reserved), [eligible.data]);
  const pendingCount = available
    .filter((o) => selectedIds.includes(o.transferId))
    .reduce((sum, o) => sum + o.pendingRevisions, 0);
  const send = useSaveAction<RequestOutcome>({
    mutationFn: async () => {
      const response = await apiRequest("POST", base + "/requests", {
        destinationLocationId: destinationId,
        transferIds: selectedIds,
      });
      return response.json();
    },
    invalidate: [[base + "/eligible"], [base + "/recent"]],
    success: (data) => ({
      title: data.ok
        ? stockTransferOrderText("stock-transfer-order.approvalRequestSent")
        : stockTransferOrderText("stock-transfer-order.deliveryNeedsVerification"),
      description: data.message,
      variant: data.ok ? "default" : "destructive",
    }),
    onSaved: (data) => setResult(data),
    errorTitle: stockTransferOrderText("stock-transfer-order.approvalRequestNotSent"),
  });
  const enrollLegacy = useSaveAction({
    mutationFn: async () =>
      (
        await apiRequest("POST", base + "/enroll-legacy", {
          destinationLocationId: destinationId,
          transferIds: legacyIds,
          acknowledge: true,
        })
      ).json(),
    invalidate: [[base + "/legacy"], [base + "/eligible"]],
    success: stockTransferOrderText("stock-transfer-order.historicalStockTransferOrders"),
    onSaved: () => setLegacyIds([]),
    errorTitle: stockTransferOrderText("stock-transfer-order.historicalOrderEnrollmentFaile"),
  });
  const cancel = useSaveAction({
    mutationFn: async (batchId: number) =>
      (await apiRequest("POST", base + "/requests/" + batchId + "/cancel", {})).json(),
    invalidate: [[base + "/eligible"], [base + "/recent"]],
    success: stockTransferOrderText("stock-transfer-order.approvalRequestCancelled"),
    onSaved: () => setSelectedIds([]),
    errorTitle: stockTransferOrderText("stock-transfer-order.couldNotCancelApproval"),
  });

  function selectDestination(value: string) {
    setDestinationId(Number(value));
    autoSelected.current = null;
    setSelectedIds([]);
    setLegacyIds([]);
    setResult(null);
  }
  function toggle(id: number, checked: boolean) {
    setSelectedIds((ids) => (checked ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
    setResult(null);
  }
  return {
    destinationId,
    selectedIds,
    setSelectedIds,
    legacyIds,
    setLegacyIds,
    reviewBatchId,
    setReviewBatchId,
    result,
    setResult,
    config,
    mainConnection,
    eligible,
    legacy,
    recent,
    available,
    pendingCount,
    send,
    enrollLegacy,
    cancel,
    selectDestination,
    toggle,
  };
}
