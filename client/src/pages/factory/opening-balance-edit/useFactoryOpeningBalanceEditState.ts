// Extracted from ./FactoryOpeningBalanceEdit.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useEffect, type Dispatch, type SetStateAction } from "react";
import { useLocation, useParams } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

interface OBRecord {
  id: number;
  containerId: number;
  receivedKg: string;
  usedKg: string;
  remainingKg: string;
  costPerKg: string;
  costPerKgUsd: string;
  containerNumber: string;
  currencyCode: string | null;
  fxRateToUsd: string | null;
  notes: string | null;
  supplierId: number | null;
  supplierName: string | null;
}

interface FactorySupplier {
  id: number;
  name: string;
  parentId: number | null;
}

async function readOpeningBalance(method: "GET" | "DELETE", id: string) {
  const res = await factoryApiRequest(method, `/api/factory/raw-stock/opening-balance/${id}`);
  return res.json();
}

export function useFactoryOpeningBalanceEditState() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { selectedCompany } = useCompany();
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  useEscapeToParent("/factory/raw-materials");
  const { toast } = useToast();

  const [form, setForm] = useState({
    supplierId: "",
    supplierName: "",
    receivedKg: "",
    costPerKg: "",
    currencyCode: "USD",
    fxRateToUsd: "1",
    notes: "",
  });
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const {
    data: record,
    isLoading,
    error,
    refetch,
  } = useQuery<OBRecord>({
    queryKey: companyQueryKey("/api/factory/raw-stock/opening-balance", selectedCompany?.id, id),
    queryFn: () => readOpeningBalance("GET", id),
    enabled: Boolean(selectedCompany?.id) && !!id,
  });

  const { data: suppliers } = useQuery<FactorySupplier[]>({
    queryKey: companyQueryKey(API.factory.suppliers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  useEffect(() => {
    if (record) {
      setForm({
        supplierId: record.supplierId ? String(record.supplierId) : "",
        supplierName: record.supplierName || "",
        receivedKg: record.receivedKg,
        costPerKg: record.costPerKg,
        currencyCode: record.currencyCode || "USD",
        fxRateToUsd: record.fxRateToUsd || "1",
        notes: record.notes || "",
      });
    }
  }, [record]);

  const updateMutation = useSaveAction({
    mutationFn: async () => saveOpeningBalance(form, id),
    invalidate: [
      [API.factory.rawStock.path],
      ["/api/factory/raw-stock/by-container"],
      {
        queryKey: companyQueryKey("/api/factory/raw-stock/opening-balance", selectedCompany?.id, id),
      },
    ],
    success: {
      title: t("factory-containers.saved"),
      description: t("factory-containers.openingBalanceUpdatedSuccessfu"),
    },
    errorTitle: t("factory-containers.saveFailed"),
  });

  const deleteMutation = useMutation({
    mutationFn: () => readOpeningBalance("DELETE", id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/by-container"] });
      toast({
        title: t("factory-containers.deleted"),
        description: t("factory-containers.openingBalanceRemovedBales"),
      });
      navigate("/factory/raw-materials");
    },
    onError: createDeleteOnError({ toast, t, setDeleteDialogOpen }),
  });

  const handleFieldChange = (field: string, value: string) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
      // A dollar cost has no exchange rate; the field is locked, so clear the old currency's rate.
      ...(field === "currencyCode" && value === "USD" ? { fxRateToUsd: "1" } : {}),
    }));
  };
  return {
    loadFailed: Boolean(error) && getErrorDetails(error).status !== 404,
    refetch,
    navigate,
    form,
    setDeleteDialogOpen,
    deleteDialogOpen,
    isLoading,
    record,
    suppliers,
    updateMutation,
    deleteMutation,
    handleFieldChange,
  };
}

async function saveOpeningBalance(
  form: {
    supplierId: string;
    supplierName: string;
    receivedKg: string;
    costPerKg: string;
    currencyCode: string;
    fxRateToUsd: string;
    notes: string;
  },
  id: string
) {
  const body: Record<string, unknown> = {
    receivedKg: form.receivedKg,
    costPerKg: form.costPerKg,
    currencyCode: form.currencyCode,
    fxRateToUsd: form.fxRateToUsd,
    notes: form.notes,
  };
  if (form.supplierId) {
    body.supplierId = parseInt(form.supplierId);
  } else if (form.supplierName) {
    body.supplierName = form.supplierName;
  }
  const res = await factoryApiRequest("PATCH", `/api/factory/raw-stock/opening-balance/${id}`, body);
  return res.json();
}

function createDeleteOnError({
  toast,
  t,
  setDeleteDialogOpen,
}: {
  toast: ReturnType<typeof useToast>["toast"];
  t: typeof factoryContainersText;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (err: Error) => {
    if (err?._handledGlobally) return;
    toast({ title: t("factory-containers.deleteFailed2"), description: err.message, variant: "destructive" });
    setDeleteDialogOpen(false);
  };
}
