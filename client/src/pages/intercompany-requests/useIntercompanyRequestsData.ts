// Extracted from ./IntercompanyRequests.tsx
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type ICRequest } from "./IntercompanyRequestActions";
import { API } from "@/lib/api/endpoints";
import { intercompanyText as text } from "@/i18n/catalog/intercompany";
import { doneToast } from "@/lib/errorToast";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface LedgerAccount {
  id: number;
  name: string;
  companyId: number;
}

const approvedToast = (voucherNumber?: string) =>
  doneToast(text("intercompany.approved"), text("intercompany.mirrorVoucherCreatedIn", { voucherNumber }));

export function useIntercompanyRequestsData() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("pending");
  const [approveDialogRequest, setApproveDialogRequest] = useState<ICRequest | null>(null);
  const [dismissDialogRequest, setDismissDialogRequest] = useState<ICRequest | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [approveDescription, setApproveDescription] = useState<string>("");
  const [dismissNote, setDismissNote] = useState("");

  const {
    data: requests = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ICRequest[]>({
    queryKey: ["/api/intercompany-requests", statusFilter],
    queryFn: async () => {
      const r = await fetch(`/api/intercompany-requests?status=${statusFilter}`, { credentials: "include" });
      if (!r.ok) throw new Error(text("intercompany.failedToLoad"));
      return r.json();
    },
  });

  // Load accounts for the destination company when the approve dialog opens
  const { data: destAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.picker.path, approveDialogRequest?.destCompanyId],
    queryFn: async () => {
      if (!approveDialogRequest?.destCompanyId) return [];
      const r = await fetch(`/api/ledger-accounts?profile=picker&companyId=${approveDialogRequest.destCompanyId}`, {
        credentials: "include",
      });
      if (!r.ok) return [];
      return r.json();
    },
    enabled: !!approveDialogRequest,
  });

  const approveMutation = useMutation({
    mutationFn: async ({
      id,
      destLedgerAccountId,
      description,
    }: {
      id: number;
      destLedgerAccountId: number;
      description?: string;
    }) => {
      return apiRequest("POST", `/api/intercompany-requests/${id}/approve`, {
        destLedgerAccountId,
        description: description || undefined,
      });
    },
    onSuccess: async (response) => {
      const data = (await response.json()) as { voucherNumber?: string };
      toast(approvedToast(data.voucherNumber));
      void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests/pending-count"] });
      setApproveDialogRequest(null);
      setSelectedAccountId("");
      setApproveDescription("");
    },
    onError: saveErrorToast(toast, { title: text("intercompany.approvalFailed") }),
  });

  const dismissMutation = useMutation({
    mutationFn: async ({ id, note }: { id: number; note: string }) => {
      return apiRequest("POST", `/api/intercompany-requests/${id}/dismiss`, { note });
    },
    onSuccess: () => {
      toast({ title: text("intercompany.dismissed") });
      void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests/pending-count"] });
      setDismissDialogRequest(null);
      setDismissNote("");
    },
    onError: saveErrorToast(toast, { title: text("intercompany.dismissFailed") }),
  });

  function handleApprove() {
    if (!approveDialogRequest || !selectedAccountId) return;
    approveMutation.mutate({
      id: approveDialogRequest.id,
      destLedgerAccountId: parseInt(selectedAccountId),
      description: approveDescription.trim() || undefined,
    });
  }

  /** The dismiss dialog passes its note; resolves when the dismissal is saved. */
  async function handleDismiss(note: string = dismissNote) {
    if (!dismissDialogRequest) return;
    await dismissMutation.mutateAsync({ id: dismissDialogRequest.id, note });
  }
  return {
    statusFilter,
    setStatusFilter,
    approveDialogRequest,
    setApproveDialogRequest,
    dismissDialogRequest,
    setDismissDialogRequest,
    selectedAccountId,
    setSelectedAccountId,
    approveDescription,
    setApproveDescription,
    dismissNote,
    setDismissNote,
    requests,
    isLoading,
    isError,
    refetch,
    destAccounts,
    approveMutation,
    dismissMutation,
    handleApprove,
    handleDismiss,
  };
}
