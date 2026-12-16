// Extracted from ./useFactoryDispatchBatchDetailState.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { ClientErrorLike } from "@/lib/clientError";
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

const TRUCK_PLATE_FIELD = {
  placeholder: "e.g. LEB-1234",
  id: "ride-truck-plate",
  "data-testid": "input-truck-plate",
} as const;
const DRIVER_NAME_FIELD = {
  placeholder: "Driver name",
  id: "ride-driver-name",
  "data-testid": "input-driver-name",
} as const;
const DESTINATION_FIELD = {
  placeholder: "Destination",
  id: "ride-destination",
  "data-testid": "input-ride-destination",
} as const;
const NOTES_FIELD = { rows: 2, id: "ride-notes", "data-testid": "textarea-ride-notes" } as const;

const NO_SCANS: AuditScan[] = [];

export function useFactoryDispatchBatchDetailState() {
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
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split("T")[0]);

  const [rideForm, setRideForm] = useState({
    truckPlate: "",
    driverName: "",
    destination: "",
    notes: "",
  });

  const { data, isLoading, isError, error, refetch } = useQuery<BatchDetail>({
    queryKey: companyQueryKey(`/api/factory/dispatch-batches/${batchId}`, selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${batchId}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!batchId,
    refetchInterval: visibleTabInterval(15_000),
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
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/dispatch-batches/${batchId}/truck-rides`, {
        truckPlate: rideForm.truckPlate || undefined,
        driverName: rideForm.driverName || undefined,
        destination: rideForm.destination || undefined,
        notes: rideForm.notes || undefined,
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: (d) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: "Truck ride added", description: `Ride #${d.rideNumber} added.` });
      setAddRideOpen(false);
      setRideForm({ truckPlate: "", driverName: "", destination: "", notes: "" });
      if (d.id) navigate(`/factory/dispatch-batches/${batchId}/rides/${d.id}/scan`);
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Save failed", description: err.message, variant: "destructive" }),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", `/api/factory/dispatch-batches/${batchId}`, {});
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/dispatch-batches"] });
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: "Batch cancelled", description: "All bales have been returned to stock." });
      setCancelOpen(false);
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Cancel failed", description: err.message, variant: "destructive" }),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/dispatch-batches/${batchId}/generate-invoice`, {
        invoiceDate,
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: (d) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/dispatch-batches"] });
      toast({
        title: "Invoice generated!",
        description: `Invoice ${d.invoiceNumber} — ${d.totalBales} bales — ${data?.batch.currency} ${fmt(d.grandTotal)}`,
      });
      setGenerateOpen(false);
      setPreviewOpen(false);
      void refetch();
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Generation failed", description: err.message, variant: "destructive" }),
  });

  const reopenRideMutation = useMutation({
    mutationFn: async ({ rideId, reason }: { rideId: number; reason: string }) => {
      const res = await apiRequest("POST", `/api/factory/dispatch-truck-rides/${rideId}/reopen`, { reason });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: "Ride reopened", description: "The truck ride is now back to LOADING status." });
      setReopenRideId(null);
      setReopenReason("");
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Update failed", description: err.message, variant: "destructive" }),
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

function useAuditScans(
  batchId: number | null,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  me: { role: string } | undefined,
  showBales: boolean,
  isDeveloper: boolean
) {
  return useQuery<AuditScan[]>({
    queryKey: companyQueryKey(`/api/factory/dispatch-batches/${batchId}/audit`, selectedCompany?.id, me?.role ?? null),
    placeholderData: () => undefined,
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${batchId}/audit`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!batchId && showBales && isDeveloper,
  });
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
  return (
    <Dialog open={addRideOpen} onOpenChange={setAddRideOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Truck Ride</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={TRUCK_PLATE_FIELD.id}>Truck Plate</Label>
            <Input
              {...TRUCK_PLATE_FIELD}
              value={rideForm.truckPlate}
              onChange={(e) => setRideForm((f) => ({ ...f, truckPlate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={DRIVER_NAME_FIELD.id}>Driver Name</Label>
            <Input
              {...DRIVER_NAME_FIELD}
              value={rideForm.driverName}
              onChange={(e) => setRideForm((f) => ({ ...f, driverName: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={DESTINATION_FIELD.id}>Destination</Label>
            <Input
              {...DESTINATION_FIELD}
              value={rideForm.destination}
              onChange={(e) => setRideForm((f) => ({ ...f, destination: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={NOTES_FIELD.id}>Notes</Label>
            <Textarea
              {...NOTES_FIELD}
              value={rideForm.notes}
              onChange={(e) => setRideForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAddRideOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => addRideMutation.mutate()}
            disabled={addRideMutation.isPending}
            data-testid="button-add-ride-submit"
          >
            {addRideMutation.isPending ? "Adding..." : "Add & Open Scanner"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
