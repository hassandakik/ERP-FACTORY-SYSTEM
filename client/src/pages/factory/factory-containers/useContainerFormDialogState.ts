// Extracted from ./ContainerFormDialog.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { enqueueRequest } from "@/lib/offlineQueue";
import {
  ensureDatedAutoFxRate,
  stripTrailingZeros,
  type ContainerFormDialogProps,
  type FormData,
  type OtherChargeLine,
} from "./ContainerFormDialogEnsureDatedAutoFxRate";
import { useContainerFormDialogFormState } from "./useContainerFormDialogFormState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

/**
 * The container's single-row other-charge columns, kept in step with its charge lines
 * so the offload dialog prefills the amount (the sum), account and currency.
 *
 * An older container can hold a charge total with no lines behind it: with no line
 * entered, that total and its currency stay as they are.
 */
function otherChargeColumns(lines: OtherChargeLine[], hasStoredLines: boolean, data: FormData) {
  const charged = lines.filter((line) => parseFloat(line.amount || "0") > 0);
  const total = charged.reduce((sum, line) => sum + parseFloat(line.amount), 0);
  const accountId = charged[0]?.ledgerAccountId || data.otherChargesAccountId;
  const keepsChargeTotal = !hasStoredLines && charged.length === 0 && parseFloat(data.otherCharges || "0") > 0;
  return {
    keepsChargeTotal,
    otherCharges: keepsChargeTotal ? data.otherCharges : String(total),
    otherChargesAccountId: accountId ? parseInt(accountId) : null,
    otherChargesCurrencyCode: keepsChargeTotal ? undefined : charged[0]?.currencyCode || null,
  };
}

export function useContainerFormDialogState({
  open,
  editingContainer,
  suppliers,
  ledgerAccounts,
  onClose,
}: ContainerFormDialogProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const containerFormDialogFormState = useContainerFormDialogFormState(editingContainer);
  const {
    toast,
    wrapAdminAction,
    AdminDialog,
    formData,
    setFormData,
    currency,
    setCurrency,
    fxRate,
    setFxRate,
    fxRateSource,
    setFxRateSource,
    fxEffectiveDate,
    fxIsSuggestion,
    otherChargeLines,
    otherChargesLoaded,
    hasStoredChargeLines,
    setOtherChargeLines,
    resetForm,
  } = containerFormDialogFormState;
  const { activeSuppliers, selectedSupplier, brokerMismatch } = supplierSelection(suppliers, formData);
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: FormData }) => {
      const freightAmt = parseFloat(data.freight || "0");
      const freightPaidBy = data.freightPaidBy || "supplier";
      const resolveSupplierId = () => (data.supplierId ? parseInt(data.supplierId) : null);
      const resolveFxRateToUsd = () => (fxRateSource === "manual" ? fxRate : undefined);
      const { keepsChargeTotal, ...chargeColumns } = otherChargeColumns(otherChargeLines, hasStoredChargeLines, data);
      const payload = {
        ...data,
        supplierId: resolveSupplierId(),
        currencyCode: currency,
        fxRateToUsd: resolveFxRateToUsd(),
        fxRateSource,
        commissionAmount: data.commissionAmount || "0",
        commissionCurrencyCode: data.commissionCurrencyCode || currency,
        commissionAccountId: data.commissionAccountId ? parseInt(data.commissionAccountId) : null,
        commissionSupplierId: data.commissionSupplierId ? parseInt(data.commissionSupplierId) : null,
        commissionNotes: data.commissionNotes || null,
        freight: data.freight || "0",
        freightCurrencyCode: data.freightCurrencyCode || "USD",
        freightAccountId: data.freightAccountId ? parseInt(data.freightAccountId) : null,
        // Always send payer fields explicitly — never rely on spread alone
        freightPaidBy,
        freightOwnAccountId: ownFreightAccountId(freightAmt, freightPaidBy, data),
        freightSupplierId: resolveFreightSupplierId(freightAmt, freightPaidBy, data),
        ...chargeColumns,
      };
      // PATCH only the accounting fields the user actually changed. Submitting
      // the entire goods form can make legacy containers with no import journal
      // look like a new payable event even during notes/freight-only edits.
      const initializeContainerForm = () => {
        if (editingContainer?.id === id) {
          const original = editingContainer;
          const patch = payload as Record<string, unknown>;
          const normalized = (field: string, value: unknown): string => {
            if (field === "supplierId") return value == null || value === "" ? "" : String(value);
            if (field === "totalKg" || field === "ratePerKg" || field === "fxRateToUsd")
              return stripTrailingZeros(value as string | number | null | undefined) || "0";
            if (field === "currencyCode") return String(value || "USD").toUpperCase();
            return String(value || "auto").toLowerCase();
          };
          const goodsFields = [
            "supplierId",
            "totalKg",
            "ratePerKg",
            "currencyCode",
            "fxRateSource",
            "fxRateToUsd",
          ] as const;
          const changedMode =
            normalized("currencyCode", patch.currencyCode) !== normalized("currencyCode", original.currencyCode) ||
            normalized("fxRateSource", patch.fxRateSource) !== normalized("fxRateSource", original.fxRateSource);
          for (const field of goodsFields) {
            if (patch[field] === undefined) continue;
            // A deliberate switch to manual mode must retain its explicitly
            // chosen rate so the server validates it even if numerically equal.
            if (field === "fxRateToUsd" && changedMode) continue;
            if (normalized(field, patch[field]) === normalized(field, original[field])) delete patch[field];
          }
        }
      };
      initializeContainerForm();
      // A change to goods/FX can post or reprice a liability. Record any
      // suggested auto rate for the document date before that server write.
      const matchesFxRateSourceAuto = () =>
        fxRateSource === "auto" &&
        ["supplierId", "totalKg", "ratePerKg", "currencyCode", "fxRateSource"].some(
          (field) => (payload as Record<string, unknown>)[field] !== undefined
        );
      if (matchesFxRateSourceAuto()) {
        await ensureDatedAutoFxRate(currency, data.arrivalDate);
      }
      const validCharges = otherChargeLines
        .filter((l) => parseFloat(l.amount || "0") > 0)
        .map((l) => ({
          description: l.narration?.trim() || t("factory-containers.otherCharge"),
          amount: l.amount,
          currencyCode: l.currencyCode || currency,
          ledgerAccountId: l.ledgerAccountId ? parseInt(l.ledgerAccountId) : null,
        }));
      let container: unknown;
      try {
        const res = await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, payload);
        container = await res.json();
      } catch (err) {
        const handleSaveError = createHandleSaveError({ err, validCharges, id });
        handleSaveError();
      }
      if (!keepsChargeTotal) {
        await factoryApiRequest("POST", `/api/factory/containers/${id}/other-charges/sync`, { charges: validCharges });
      }
      return container;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      toast({
        title: t("factory-containers.containerSaved"),
        description:
          parseFloat(vars.data.commissionAmount || "0") > 0
            ? t("factory-containers.commissionLinked")
            : t("factory-containers.containerUpdated"),
      });
      resetForm();
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.updateFailed") }),
  });

  const handleSubmit = () => {
    if (!editingContainer || updateMutation.isPending) return;
    const freightAmt = parseFloat(formData.freight || "0");
    if (freightAmt > 0 && formData.freightPaidBy === "own" && !formData.freightOwnAccountId) {
      toast({ title: t("factory-containers.selectTheAccountThat"), variant: "destructive" });
      return;
    }
    wrapAdminAction(
      () => updateMutation.mutate({ id: editingContainer.id, data: formData }),
      t("factory-containers.updateContainer")
    );
  };
  return {
    AdminDialog,
    activeSuppliers,
    brokerMismatch,
    currency,
    formData,
    fxEffectiveDate,
    fxIsSuggestion,
    fxRate,
    fxRateSource,
    handleSubmit,
    ledgerAccounts,
    onClose,
    open,
    otherChargeLines,
    otherChargesLoaded,
    resetForm,
    selectedSupplier,
    setCurrency,
    setFormData,
    setFxRate,
    setFxRateSource,
    setOtherChargeLines,
    updateMutation,
  };
}

function resolveFreightSupplierId(freightAmt: number, freightPaidBy: "supplier" | "own", data: FormData) {
  return freightAmt > 0 && freightPaidBy === "supplier" && data.freightSupplierId
    ? parseInt(data.freightSupplierId)
    : null;
}

function ownFreightAccountId(freightAmt: number, freightPaidBy: "supplier" | "own", data: FormData) {
  return freightAmt > 0 && freightPaidBy === "own" && data.freightOwnAccountId
    ? parseInt(data.freightOwnAccountId)
    : null;
}

function supplierSelection(suppliers: ContainerFormDialogProps["suppliers"], formData: FormData) {
  const activeSuppliers = suppliers?.filter((s) => s.isActive) ?? [];
  const selectedSupplier = activeSuppliers.find((s) => String(s.id) === formData.supplierId) ?? null;
  // The commission recipient must not restrict which goods supplier can be selected.
  const brokerMismatch =
    !!selectedSupplier?.parentId &&
    !!formData.commissionSupplierId &&
    selectedSupplier.parentId !== parseInt(formData.commissionSupplierId);
  return { activeSuppliers, selectedSupplier, brokerMismatch };
}

function createHandleSaveError({
  err,
  validCharges,
  id,
}: {
  err: unknown;
  validCharges: { description: string; amount: string; currencyCode: string; ledgerAccountId: number | null }[];
  id: number;
}) {
  return () => {
    if (getErrorDetails(err).name === "OfflineQueued" && validCharges.length > 0) {
      enqueueRequest(
        `/api/factory/containers/${id}/other-charges/sync`,
        "POST",
        JSON.stringify({ charges: validCharges }),
        "Container Charges"
      );
    }
    throw err;
  };
}
