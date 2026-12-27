// Extracted from ./useFactoryLocationInventoryActions.ts
import { apiRequest } from "@/lib/queryClient";
import { useEffect } from "react";
import type { CustomerProformaRecord } from "./types";
import { buildEditProformaSelections } from "./inventoryModelHelpers";
import { useFactoryLocationInventoryState } from "./useFactoryLocationInventoryState";

export function useFactoryLocationInventoryEditModeEffects({
  editModeInitialized,
  editProformaLines,
  editingProformaId,
  inventoryData,
  inventoryLoading,
  selectedLocation,
  setEditModeInitialized,
  setEditProformaLines,
  setEditingProformaId,
  setProformaDestination,
  setProformaMode,
  setProformaName,
  setSelectedCustomerId,
  setSelections,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>>,
  | "editModeInitialized"
  | "editProformaLines"
  | "editingProformaId"
  | "inventoryData"
  | "inventoryLoading"
  | "selectedLocation"
  | "setEditModeInitialized"
  | "setEditProformaLines"
  | "setEditingProformaId"
  | "setProformaDestination"
  | "setProformaMode"
  | "setProformaName"
  | "setSelectedCustomerId"
  | "setSelections"
>) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("editProformaId");
    const editName = params.get("editProformaName");
    const editCustId = params.get("editCustomerId");
    if (editId && editName && editCustId) {
      const proformaId = parseInt(editId);
      setEditingProformaId(proformaId);
      setProformaName(decodeURIComponent(editName));
      setSelectedCustomerId(editCustId);
      setProformaMode(true);
      apiRequest("GET", `/api/factory/customer-proformas?customerId=${editCustId}`)
        .then((r) => r.json())
        .then((proformas: CustomerProformaRecord[]) => {
          const found = proformas.find((proforma) => proforma.id === proformaId);
          setProformaDestination(found?.destination || "");
          if (found?.lines?.length) {
            setEditProformaLines(
              found.lines.map((line) => ({
                articleCode: line.articleCode,
                quantity: line.quantity,
                pricePerBale: line.pricePerBale,
                productName: line.productName,
              }))
            );
          }
        })
        .catch(() => {
          // Prefill is a convenience; on failure the edit form starts empty.
        });
    }
  }, [
    setEditProformaLines,
    setEditingProformaId,
    setProformaDestination,
    setProformaMode,
    setProformaName,
    setSelectedCustomerId,
  ]);

  useEffect(() => {
    if (
      !editingProformaId ||
      editProformaLines.length === 0 ||
      !selectedLocation ||
      inventoryLoading ||
      editModeInitialized
    )
      return;
    const newSelections = buildEditProformaSelections(inventoryData, editProformaLines);
    if (newSelections.size > 0) setSelections(newSelections);
    setEditModeInitialized(true);
  }, [
    editingProformaId,
    editProformaLines,
    selectedLocation,
    inventoryData,
    inventoryLoading,
    editModeInitialized,
    setEditModeInitialized,
    setSelections,
  ]);
}
