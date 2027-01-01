// Extracted from ./IntercompanyRequests.tsx
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { type ICRequest } from "./IntercompanyRequestActions";
import { API } from "@/lib/api/endpoints";
import { intercompanyText as text } from "@/i18n/catalog/intercompany";
import { doneToast } from "@/lib/errorToast";

interface LedgerAccount {
  id: number;
  name: string;
  companyId: number;
}

const approvedToast = (voucherNumber?: string) =>
  doneToast(text("intercompany.approved"), text("intercompany.mirrorVoucherCreatedIn", { voucherNumber }));

const approveSchema = z.object({
  selectedAccountId: z.string(),
  approveDescription: z.string(),
});

export function useIntercompanyRequestsData() {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [approveDialogRequest, setApproveDialogRequest] = useState<ICRequest | null>(null);
  const [dismissDialogRequest, setDismissDialogRequest] = useState<ICRequest | null>(null);
  const approveForm = useFormDialogForm(approveSchema, { selectedAccountId: "", approveDescription: "" });
  const [selectedAccountId, setSelectedAccountId] = useFormDialogValue(approveForm, "selectedAccountId");
  const [approveDescription, setApproveDescription] = useFormDialogValue(approveForm, "approveDescription");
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

  const approveMutation = useSaveAction({
    mutationFn: async ({
      id,
      destLedgerAccountId,
      description,
    }: {
      id: number;
      destLedgerAccountId: number;
      description?: string;
    }) => {
      const response = await apiRequest("POST", `/api/intercompany-requests/${id}/approve`, {
        destLedgerAccountId,
        description: description || undefined,
      });
      return (await response.json()) as { voucherNumber?: string };
    },
    invalidate: [["/api/intercompany-requests"], ["/api/intercompany-requests/pending-count"]],
    success: (data) => approvedToast(data.voucherNumber),
    onSaved: () => {
      setApproveDialogRequest(null);
      setSelectedAccountId("");
      setApproveDescription("");
    },
    errorTitle: text("intercompany.approvalFailed"),
  });

  const dismissMutation = useSaveAction({
    mutationFn: async ({ id, note }: { id: number; note: string }) => {
      return apiRequest("POST", `/api/intercompany-requests/${id}/dismiss`, { note });
    },
    invalidate: [["/api/intercompany-requests"], ["/api/intercompany-requests/pending-count"]],
    success: text("intercompany.dismissed"),
    onSaved: () => {
      setDismissDialogRequest(null);
      setDismissNote("");
    },
    errorTitle: text("intercompany.dismissFailed"),
  });

  async function handleApprove() {
    if (!approveDialogRequest || !selectedAccountId) return;
    await approveMutation.mutateAsync({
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
    approveForm,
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
