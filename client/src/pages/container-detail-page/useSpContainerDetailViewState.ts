// Extracted from ./ContainerDetailPage.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { queryClient } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { type ExistingRecordChangeAccess, useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { SpContainerDetailResponse } from "../containers/types";

import { formatUsd } from "@/lib/moneyDisplay";
import { API } from "@/lib/api/endpoints";
import { containerDetailPageText } from "@/i18n/catalog/container-detail-page";
import { saveErrorToast } from "@/lib/saveErrorToast";
export function fmt2(v: number | string | null | undefined) {
  const n = parseFloat(String(v ?? "0"));
  return isNaN(n) ? "$0.00" : formatUsd(n, 2);
}

const editSchema = z.object({
  supplierId: z.number().optional(),
  supplierName: z.string().min(1, { error: () => containerDetailPageText("container-detail-page.required") }),
  containerNumber: z.string().optional(),
  invoiceNumber: z.string().min(1, { error: () => containerDetailPageText("container-detail-page.required") }),
  invoiceDate: z.string().min(1, { error: () => containerDetailPageText("container-detail-page.required") }),
  invoiceTotalUsd: z.string().min(1, { error: () => containerDetailPageText("container-detail-page.required") }),
  discountPct: z.string().optional(),
  freightEstimateUsd: z.string().optional(),
  notes: z.string().optional(),
});

type EditForm = z.infer<typeof editSchema>;

const BLANK_CONTAINER: EditForm = {
  supplierId: undefined,
  supplierName: "",
  containerNumber: "",
  invoiceNumber: "",
  invoiceDate: "",
  invoiceTotalUsd: "",
  discountPct: "0",
  freightEstimateUsd: "0",
  notes: "",
};

async function readSpContainer(id: string | undefined) {
  const res = await fetch(`/api/sp/containers/${id}`, { credentials: "include" });
  // Only "not found" means the container may be an ordinary one; any other refusal is a failed load.
  if (!res.ok && res.status !== 404) throw res;
  return res.json();
}

export function useSpContainerDetailViewState() {
  const { id } = useParams<{ id: string }>();
  const [showOffloadDialog, setShowOffloadDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatDisplayDate } = useDateFormat();

  const container = useQuery<SpContainerDetailResponse>({
    queryKey: [`/api/sp/containers/${id}`],
    queryFn: () => readSpContainer(id),
    enabled: !!id,
  });
  const spc = container.data;

  const { data: suppliers = [] } = useQuery<{ id: number; legalName: string; code: string }[]>({
    queryKey: [API.suppliers.list.path],
  });

  const editForm = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    defaultValues: BLANK_CONTAINER,
  });

  const editMutation = useMutation({
    mutationFn: async (data: EditForm) => sendItemEdit(recordChanges, id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/sp/containers/${id}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/containers"] });
      toast({
        title: containerDetailPageText("container-detail-page.containerUpdated"),
        description: containerDetailPageText("container-detail-page.accountingVoucherHasBeen"),
      });
      setShowEditDialog(false);
    },
    onError: saveErrorToast(toast, { title: containerDetailPageText("container-detail-page.updateFailed") }),
  });

  const openEdit = () => {
    if (!spc || "message" in spc) return;
    editForm.reset({
      supplierId: spc.supplierId ?? undefined,
      supplierName: spc.supplierName ?? "",
      containerNumber: spc.containerNumber ?? "",
      invoiceNumber: spc.invoiceNumber ?? "",
      invoiceDate: spc.invoiceDate ?? "",
      invoiceTotalUsd: spc.invoiceTotalUsd ?? "",
      discountPct: spc.discountPct ?? "0",
      freightEstimateUsd: spc.freightEstimateUsd ?? "0",
      notes: spc.notes ?? "",
    });
    setShowEditDialog(true);
  };
  return {
    loadFailed: container.isError && !spc,
    reload: () => void container.refetch(),
    editForm,
    editMutation,
    formatDisplayDate,
    id,
    isLoading: container.isLoading,
    openEdit,
    recordChanges,
    setShowEditDialog,
    setShowOffloadDialog,
    showEditDialog,
    showOffloadDialog,
    spc,
    suppliers,
    toast,
  };
}

async function sendItemEdit(recordChanges: ExistingRecordChangeAccess, id: string, data: EditForm) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  const res = await fetch(`/api/sp/containers/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.message || containerDetailPageText("container-detail-page.failedToUpdateContainer"));
  }
  return res.json();
}
