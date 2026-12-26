import { useAuditScans } from "./useAuditScans";
// Extracted from ./useFactoryDispatchBatchDetailState.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useState } from "react";
import { useLocation, useRoute } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { AuditScan, BatchDetail, InvoicePreview } from "./types";
import { fmt } from "./utils";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { API } from "@/lib/api/endpoints";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

const TRUCK_PLATE_FIELD = {
  get placeholder() {
    return factoryLoadingText("factory-loading.eGLeb1234");
  },
  id: "ride-truck-plate",
  "data-testid": "input-truck-plate",
} as const;
const DRIVER_NAME_FIELD = {
  get placeholder() {
    return factoryLoadingText("factory-loading.driverName");
  },
  id: "ride-driver-name",
  "data-testid": "input-driver-name",
} as const;
const DESTINATION_FIELD = {
  get placeholder() {
    return factoryLoadingText("factory-loading.destination");
  },
  id: "ride-destination",
  "data-testid": "input-ride-destination",
} as const;
const NOTES_FIELD = { rows: 2, id: "ride-notes", "data-testid": "textarea-ride-notes" } as const;

const NO_SCANS: AuditScan[] = [];

export function useFactoryDispatchBatchDetailState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const [, params] = useRoute("/factory/dispatch-batches/:id");
  const batchId = params?.id ? parseInt(params.id) : null;
  const { toast } = useToast();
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

  const addRideMutation = useMutation({
    mutationFn: createAddRideRequest({ batchId, rideForm }),
    onSuccess: (d) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({
        title: t("factory-loading.truckRideAdded"),
        description: t("factory-loading.rideAdded", { rideNumber: String(d.rideNumber) }),
      });
      setAddRideOpen(false);
      setRideForm({ truckPlate: "", driverName: "", destination: "", notes: "" });
      if (d.id) navigate(`/factory/dispatch-batches/${batchId}/rides/${d.id}/scan`);
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", `/api/factory/dispatch-batches/${batchId}`, {});
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/dispatch-batches"] });
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: t("factory-loading.batchCancelled"), description: t("factory-loading.allBalesHaveBeen") });
      setCancelOpen(false);
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.cancelFailed") }),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/dispatch-batches/${batchId}/generate-invoice`, {
        invoiceDate,
      });
      return res.json();
    },
    onSuccess: (d) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/dispatch-batches"] });
      toast({
        title: t("factory-loading.invoiceGenerated"),
        description: t("factory-loading.invoiceBales", {
          invoiceNumber: String(d.invoiceNumber),
          totalBales: String(d.totalBales),
          currency: String(data?.batch.currency),
          fmt: String(fmt(d.grandTotal)),
        }),
      });
      setGenerateOpen(false);
      setPreviewOpen(false);
      void refetch();
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.generationFailed") }),
  });

  const reopenRideMutation = useMutation({
    mutationFn: async ({ rideId, reason }: { rideId: number; reason: string }) => {
      const res = await apiRequest("POST", `/api/factory/dispatch-truck-rides/${rideId}/reopen`, { reason });
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: t("factory-loading.rideReopened"), description: t("factory-loading.theTruckRideIs") });
      setReopenRideId(null);
      setReopenReason("");
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.updateFailed") }),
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
  return (
    <Dialog open={addRideOpen} onOpenChange={setAddRideOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-loading.addTruckRide")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={TRUCK_PLATE_FIELD.id}>{t("factory-loading.truckPlate")}</Label>
            <Input
              {...TRUCK_PLATE_FIELD}
              value={rideForm.truckPlate}
              onChange={(e) => setRideForm((f) => ({ ...f, truckPlate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={DRIVER_NAME_FIELD.id}>{t("factory-loading.driverName2")}</Label>
            <Input
              {...DRIVER_NAME_FIELD}
              value={rideForm.driverName}
              onChange={(e) => setRideForm((f) => ({ ...f, driverName: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={DESTINATION_FIELD.id}>{t("factory-loading.destination")}</Label>
            <Input
              {...DESTINATION_FIELD}
              value={rideForm.destination}
              onChange={(e) => setRideForm((f) => ({ ...f, destination: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={NOTES_FIELD.id}>{t("factory-loading.notes")}</Label>
            <Textarea
              {...NOTES_FIELD}
              value={rideForm.notes}
              onChange={(e) => setRideForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAddRideOpen(false)}>
            {t("factory-loading.cancel")}
          </Button>
          <Button
            onClick={() => addRideMutation.mutate()}
            disabled={addRideMutation.isPending}
            data-testid="button-add-ride-submit"
          >
            {addRideMutation.isPending ? t("factory-loading.adding") : t("factory-loading.addOpenScanner")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
