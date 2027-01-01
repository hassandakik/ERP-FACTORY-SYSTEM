import { formatNumber } from "@/lib/format";
import { useAuditScans } from "./useAuditScans";
// Extracted from ./useFactoryDispatchBatchDetailState.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useState, type Dispatch, type SetStateAction } from "react";
import { useLocation, useRoute } from "wouter";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { AuditScan, BatchDetail, InvoicePreview } from "./types";

import { API } from "@/lib/api/endpoints";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

const NO_SCANS: AuditScan[] = [];

export function useFactoryDispatchBatchDetailState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const [, params] = useRoute("/factory/dispatch-batches/:id");
  const batchId = params?.id ? parseInt(params.id) : null;
  const { formatDisplayDate } = useDateFormat();

  const [addRideOpen, setAddRideOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [reopenRideId, setReopenRideId] = useState<number | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const { data: me } = useQuery<{ role: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(me?.role, "system.developer");
  const recordChanges = useExistingRecordChangeAccess();

  const [showBales, setShowBales] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(getAppDate);

  const [rideForm, setRideForm] = useState({
    truckPlate: "",
    driverName: "",
    destination: "",
    notes: "",
  });

  const { data, isLoading, isError, error, refetch } = useQuery<BatchDetail>({
    queryKey: companyQueryKey(`/api/factory/dispatch-batches/${batchId}`, selectedCompany?.id),
    queryFn: createQueryFn({ batchId }),
    enabled: Boolean(selectedCompany?.id) && !!batchId,
    refetchInterval: visibleTabInterval(30_000),
  });

  const { data: preview, isLoading: previewLoading } = useQuery<InvoicePreview>({
    queryKey: companyQueryKey(`/api/factory/dispatch-batches/${batchId}/invoice-preview`, selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${batchId}/invoice-preview`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!batchId && previewOpen,
    staleTime: 15000,
  });

  const { data: auditScans = NO_SCANS } = useAuditScans(batchId, selectedCompany, me, showBales, isDeveloper);

  const addRideMutation = useSaveAction({
    mutationFn: createAddRideRequest({ batchId, rideForm }),
    invalidate: [[`/api/factory/dispatch-batches/${batchId}`]],
    success: (d) => ({
      title: t("factory-loading.truckRideAdded"),
      description: t("factory-loading.rideAdded", { rideNumber: String(d.rideNumber) }),
    }),
    onSaved: (d) => {
      setAddRideOpen(false);
      setRideForm({ truckPlate: "", driverName: "", destination: "", notes: "" });
      if (d.id) navigate(`/factory/dispatch-batches/${batchId}/rides/${d.id}/scan`);
    },
    errorTitle: t("factory-loading.saveFailed"),
  });

  const cancelMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", `/api/factory/dispatch-batches/${batchId}`, {});
      return res.json();
    },
    invalidate: [["/api/factory/dispatch-batches"], [`/api/factory/dispatch-batches/${batchId}`]],
    success: { title: t("factory-loading.batchCancelled"), description: t("factory-loading.allBalesHaveBeen") },
    onSaved: () => {
      setCancelOpen(false);
    },
    errorTitle: t("factory-loading.cancelFailed"),
  });

  const generateMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/dispatch-batches/${batchId}/generate-invoice`, {
        invoiceDate,
      });
      return res.json();
    },
    invalidate: [[`/api/factory/dispatch-batches/${batchId}`], ["/api/factory/dispatch-batches"]],
    success: (d) => ({
      title: t("factory-loading.invoiceGenerated"),
      description: t("factory-loading.invoiceBales", {
        invoiceNumber: String(d.invoiceNumber),
        totalBales: String(d.totalBales),
        currency: String(data?.batch.currency),
        fmt: String(formatNumber(d.grandTotal)),
      }),
    }),
    onSaved: () => {
      setGenerateOpen(false);
      setPreviewOpen(false);
      void refetch();
    },
    errorTitle: t("factory-loading.generationFailed"),
  });

  const reopenRideMutation = useSaveAction({
    mutationFn: async ({ rideId, reason }: { rideId: number; reason: string }) => {
      const res = await apiRequest("POST", `/api/factory/dispatch-truck-rides/${rideId}/reopen`, { reason });
      return res.json();
    },
    invalidate: [[`/api/factory/dispatch-batches/${batchId}`]],
    success: { title: t("factory-loading.rideReopened"), description: t("factory-loading.theTruckRideIs") },
    onSaved: () => {
      setReopenRideId(null);
      setReopenReason("");
    },
    errorTitle: t("factory-loading.updateFailed"),
  });
  return {
    addRideMutation,
    addRideOpen,
    auditScans,
    batchId,
    cancelMutation,
    cancelOpen,
    data,
    error,
    formatDisplayDate,
    generateMutation,
    generateOpen,
    invoiceDate,
    isDeveloper,
    isError,
    isLoading,
    me,
    navigate,
    preview,
    previewLoading,
    previewOpen,
    recordChanges,
    reopenReason,
    reopenRideId,
    reopenRideMutation,
    rideForm,
    setAddRideOpen,
    setCancelOpen,
    setGenerateOpen,
    setInvoiceDate,
    setPreviewOpen,
    setReopenReason,
    setReopenRideId,
    setRideForm,
    setShowBales,
    showBales,
  };
}

export function FactoryDispatchAddRideDialog({
  addRideOpen,
  setAddRideOpen,
  rideForm,
  setRideForm,
  addRideMutation,
}: {
  addRideOpen: boolean;
  setAddRideOpen: Dispatch<SetStateAction<boolean>>;
  rideForm: { truckPlate: string; driverName: string; destination: string; notes: string };
  setRideForm: Dispatch<SetStateAction<{ truckPlate: string; driverName: string; destination: string; notes: string }>>;
  addRideMutation: Pick<
    ReturnType<typeof useFactoryDispatchBatchDetailState>,
    "addRideMutation" | "addRideOpen" | "rideForm" | "setAddRideOpen" | "setRideForm"
  >["addRideMutation"];
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const form = useLinkedDialogForm(rideForm);
  const set = (field: keyof typeof rideForm) => (value: string) => setRideForm((f) => ({ ...f, [field]: value }));
  return (
    <FormDialog
      open={addRideOpen}
      onOpenChange={setAddRideOpen}
      form={form}
      title={t("factory-loading.addTruckRide")}
      onSubmit={() => addRideMutation.mutate()}
      pending={addRideMutation.isPending}
      submit={{
        label: t("factory-loading.addOpenScanner"),
        pendingLabel: t("factory-loading.adding"),
        testId: "button-add-ride-submit",
      }}
      cancel={{ label: t("factory-loading.cancel") }}
      otherErrors="caller"
    >
      <FormTextField
        control={form.control}
        name="truckPlate"
        label={t("factory-loading.truckPlate")}
        onValueChange={set("truckPlate")}
        inputProps={{ placeholder: t("factory-loading.eGLeb1234") }}
        testId="input-truck-plate"
      />
      <FormTextField
        control={form.control}
        name="driverName"
        label={t("factory-loading.driverName2")}
        onValueChange={set("driverName")}
        inputProps={{ placeholder: t("factory-loading.driverName") }}
        testId="input-driver-name"
      />
      <FormTextField
        control={form.control}
        name="destination"
        label={t("factory-loading.destination")}
        onValueChange={set("destination")}
        inputProps={{ placeholder: t("factory-loading.destination") }}
        testId="input-ride-destination"
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-loading.notes")}
        onValueChange={set("notes")}
        textareaProps={{ rows: 2 }}
        testId="textarea-ride-notes"
      />
    </FormDialog>
  );
}

function createAddRideRequest({
  batchId,
  rideForm,
}: {
  batchId: number | null;
  rideForm: { truckPlate: string; driverName: string; destination: string; notes: string };
}) {
  return async () => {
    const res = await apiRequest("POST", `/api/factory/dispatch-batches/${batchId}/truck-rides`, {
      truckPlate: rideForm.truckPlate || undefined,
      driverName: rideForm.driverName || undefined,
      destination: rideForm.destination || undefined,
      notes: rideForm.notes || undefined,
    });
    return res.json();
  };
}

function createQueryFn({ batchId }: { batchId: number | null }) {
  return async () => {
    const res = await fetch(`/api/factory/dispatch-batches/${batchId}`, { credentials: "include" });
    if (!res.ok) throw new Error((await res.json()).message);
    return res.json();
  };
}
