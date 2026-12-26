// Extracted from ./ContainerVerification.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useContainerVerificationData } from "./useContainerVerificationData";
import { workspaceRoutePrefix } from "../daybook/voucherdetailsdialog/purchaseOrderLinks";
import { containerverificationText as text } from "@/i18n/catalog/containerverification";
import { doneToast, errorToast } from "@/lib/errorToast";

const exportFailedToast = (error: unknown) =>
  errorToast(
    text("containerverification.exportFailed"),
    error instanceof Error ? error.message : text("containerverification.pleaseTryAgain")
  );

const offlineExportToast = () =>
  doneToast(text("containerverification.notAvailableOffline"), text("containerverification.exportsRequireAConnection"));

export function useContainerVerificationComparison({
  autoCompare,
  autoCompareTriggered,
  autoPopulateMutation,
  autoSupplierId,
  autoDestinationCompanyId,
  containerData,
  containerId,
  generateComparison,
  proformas,
  selectedProformaId,
  selectedSupplierData,
  selectedSupplierId,
  setAutoCompareTriggered,
  setSelectedProformaId,
  setSelectedSupplierId,
  suppliers,
  toast,
  verificationResult,
}: Pick<
  Awaited<ReturnType<typeof useContainerVerificationData>>,
  | "autoCompare"
  | "autoCompareTriggered"
  | "autoPopulateMutation"
  | "autoSupplierId"
  | "autoDestinationCompanyId"
  | "containerData"
  | "containerId"
  | "generateComparison"
  | "proformas"
  | "selectedProformaId"
  | "selectedSupplierData"
  | "selectedSupplierId"
  | "setAutoCompareTriggered"
  | "setSelectedProformaId"
  | "setSelectedSupplierId"
  | "suppliers"
  | "toast"
  | "verificationResult"
>) {
  const openSelectedProforma = () => {
    if (!selectedSupplierId || !selectedProformaId) return;
    window.open(
      `${workspaceRoutePrefix(window.location.pathname)}/suppliers/${selectedSupplierId}/proformas?proformaId=${selectedProformaId}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const exportToExcel = async () => {
    if (!selectedSupplierId || !selectedProformaId) return;
    if (!navigator.onLine) {
      toast(offlineExportToast());
      return;
    }
    try {
      await downloadFromUrl(
        `/api/suppliers/${selectedSupplierId}/containers/${containerId}/verification-export.xlsx?proformaId=${selectedProformaId}`,
        { fileName: exportFileName(`container verification ${containerId}`, "xlsx") }
      );
    } catch (error) {
      toast(exportFailedToast(error));
    }
  };

  const exportSummaryExcel = async () => {
    if (!selectedSupplierId || !selectedProformaId) return;
    if (!navigator.onLine) {
      toast(offlineExportToast());
      return;
    }
    try {
      await downloadFromUrl(
        `/api/suppliers/${selectedSupplierId}/containers/${containerId}/verification-summary-export.xlsx?proformaId=${selectedProformaId}`,
        { fileName: exportFileName(`container verification summary ${containerId}`, "xlsx") }
      );
    } catch (error) {
      toast(exportFailedToast(error));
    }
  };

  const requestAutoPopulate = () => {
    if (!navigator.onLine) {
      toast(
        doneToast(
          text("containerverification.notAvailableOffline"),
          text("containerverification.refreshRequiresAConnection")
        )
      );
      return;
    }
    autoPopulateMutation.mutate(true);
  };

  useEffect(() => {
    const supplierId = containerData?.container?.supplierId;
    if (supplierId && !selectedSupplierId) {
      setSelectedSupplierId(String(supplierId));
    }
  }, [containerData, selectedSupplierId, setSelectedSupplierId]);

  useEffect(() => {
    if (
      containerData?.container &&
      !autoPopulateMutation.isPending &&
      !autoPopulateMutation.isSuccess &&
      !autoPopulateMutation.isError &&
      navigator.onLine
    ) {
      autoPopulateMutation.mutate(false);
    }
  }, [containerData, autoPopulateMutation]);

  // Auto-select supplier when opened via "Compare" from Daybook (supplierId URL param).
  // Do not require the supplier to exist in the active company's list: containers can
  // legitimately reference a supplier visible through the parent-company fallback.
  useEffect(() => {
    if (!autoSupplierId || selectedSupplierId) return;
    setSelectedSupplierId(autoSupplierId);
  }, [autoSupplierId, selectedSupplierId, setSelectedSupplierId]);

  // Auto-select proforma when opened via "Compare" button from Daybook.
  // Prefers the starred proforma; falls back to the most recent if none is starred.
  useEffect(() => {
    if (!autoCompare || !selectedSupplierId || proformas.length === 0 || selectedProformaId) return;
    // Each destination has its own proforma: use the destination the Compare link names
    // (e.g. a Properties import for a destination company), else the container's company.
    const destinationId = autoDestinationCompanyId ?? containerData?.container?.companyId;
    const eligible = proformas.filter((p) => (p.destinationCompanyId ?? p.companyId) === destinationId);
    const starred = eligible.find((p) => p.isStarred);
    const pick = starred ?? eligible[eligible.length - 1];
    if (pick) setSelectedProformaId(String(pick.id));
  }, [
    autoCompare,
    autoDestinationCompanyId,
    selectedSupplierId,
    proformas,
    selectedProformaId,
    containerData,
    setSelectedProformaId,
  ]);

  // Auto-generate once the list refresh has settled (the comparison reads the container directly).
  useEffect(() => {
    if (
      !autoCompare ||
      !selectedSupplierId ||
      !selectedProformaId ||
      autoCompareTriggered ||
      !(autoPopulateMutation.isSuccess || autoPopulateMutation.isError)
    )
      return;
    setAutoCompareTriggered(true);
    void generateComparison(selectedSupplierId, selectedProformaId, false);
  }, [
    autoCompare,
    selectedSupplierId,
    selectedProformaId,
    autoCompareTriggered,
    autoPopulateMutation.isSuccess,
    autoPopulateMutation.isError,
    generateComparison,
    setAutoCompareTriggered,
  ]);

  const container = containerData?.container;
  const selectedSupplier = selectedSupplierData?.supplier ?? selectedSupplierData;
  const selectedSupplierMissingFromList =
    !!selectedSupplierId && !suppliers.some((supplier) => String(supplier.id) === selectedSupplierId);
  const overloaded = verificationResult?.comparison.filter((c) => c.statusQty === "OVER_LOADED") || [];
  const lessLoaded =
    verificationResult?.comparison.filter(
      (c) => c.statusQty === "UNDER_LOADED" || c.statusQty === "MISSING_FROM_LOADED"
    ) || [];
  const notRequested = verificationResult?.comparison.filter((c) => c.statusQty === "LOADED_NOT_IN_PROFORMA") || [];
  const priceDiffs = verificationResult?.comparison.filter((c) => c.priceStatus === "PRICE_DIFF") || [];
  return {
    container,
    exportSummaryExcel,
    exportToExcel,
    lessLoaded,
    notRequested,
    openSelectedProforma,
    overloaded,
    priceDiffs,
    requestAutoPopulate,
    selectedSupplier,
    selectedSupplierMissingFromList,
  };
}
