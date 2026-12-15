// Extracted from ./usePosPriceListModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { MasterItem, POSPriceListProps } from "./types";
import { usePosPriceListDataModel } from "./usePosPriceListDataModel";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
export type ImportPreviewRow = {
  barcode: string;
  name: string;
  changes: { locationId: number; locationName: string; price: string }[];
};

/** A selling price the server accepts: a finite, non-negative number. */
function isValidPrice(value: string): boolean {
  return value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
}

function savePrice(
  pd: ReturnType<typeof usePosPriceListDataModel>,
  item: { stockItemId: number; locationId: number },
  sellingPrice: string
) {
  pd.lastSavedRef.current = { stockItemId: item.stockItemId, locationId: item.locationId };
  pd.updatePriceMutation.mutate({ stockItemId: item.stockItemId, locationId: item.locationId, sellingPrice });
}

/** Turn uploaded sheet rows into the per-item location price changes the dialog previews. */
function buildPriceImportPreview(
  rawRows: Record<string, unknown>[],
  locationCols: string[],
  nameToId: Map<string, number>
): ImportPreviewRow[] {
  const preview: ImportPreviewRow[] = [];
  for (const row of rawRows) {
    const barcode = String(row["Code"] || "").trim();
    const name = String(row["Item Name"] || "").trim();
    if (!barcode) continue;
    const changes: { locationId: number; locationName: string; price: string }[] = [];
    for (const col of locationCols) {
      const raw = row[col];
      const parsed = parseFloat(String(raw));
      const locationId = nameToId.get(col.toLowerCase().trim());
      if (locationId !== undefined && !isNaN(parsed) && parsed > 0) {
        changes.push({
          locationId,
          locationName: col,
          price: parsed.toFixed(2),
        });
      }
    }
    if (changes.length > 0) preview.push({ barcode, name, changes });
  }
  return preview;
}

export function usePosPriceListEditing({ posUser }: Pick<POSPriceListProps, "posUser">) {
  const { t } = useModuleTranslation(posCatalog);

  const pd = usePosPriceListDataModel({ posUser });

  const rejectPrice = () =>
    pd.toast({
      title: t("pos.usePosPriceListEditing.invalidPrice"),
      description: t("pos.usePosPriceListEditing.enterAValidNumber"),
      variant: "destructive",
    });

  const commitEdit = (): boolean => {
    if (!pd.editingItem || pd.updatePriceMutation.isPending) return false;
    const val = pd.editingItem.value.trim();
    if (!isValidPrice(val)) {
      rejectPrice();
      return false;
    }
    savePrice(pd, pd.editingItem, val);
    return true;
  };

  const cancelEdit = () => pd.setEditingItem(null);

  const handleKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      // Save first, then move right to the next location price (or down
      // to the next product when there is only one editable price column).
      pd.skipBlurSaveRef.current = true;
      if (commitEdit()) pd.navigateHorizontal("right");
      else pd.skipBlurSaveRef.current = false;
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
      return;
    }
    const vertical = e.key === "ArrowUp" ? "up" : e.key === "ArrowDown" ? "down" : null;
    if (vertical) {
      e.preventDefault();
      pd.skipBlurSaveRef.current = true;
      commitEdit();
      pd.navigateEdit(vertical);
      return;
    }
    const horizontal = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : null;
    if (horizontal) {
      e.preventDefault();
      pd.skipBlurSaveRef.current = true;
      commitEdit();
      pd.navigateHorizontal(horizontal);
    }
  };

  const handleBlur = () => {
    if (pd.skipBlurSaveRef.current) {
      pd.skipBlurSaveRef.current = false;
      return;
    }
    const current = pd.editingItemRef.current;
    if (!current) return;
    const val = current.value.trim();
    if (!val || isNaN(parseFloat(val))) {
      cancelEdit();
      return;
    }
    // Leaving the field must not save what Enter/Save would refuse.
    if (!isValidPrice(val)) {
      rejectPrice();
      return cancelEdit();
    }
    savePrice(pd, current, val);
  };

  const showCostPrice =
    (pd.isPrivileged || hasRolePermission(pd.currentUser?.role, "restricted.view_only")) && !posUser;

  const [exporting, setExporting] = useState(false);

  // ── Import state ─────────────────────────────────────────────────────────────
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewRow[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = async () => {
    if (!pd.isAllMode || pd.masters.length === 0) return;
    const XLSX = await import("@/lib/excelHelper");
    const rows = pd.masterItems.map((item: MasterItem) => {
      const row: Record<string, unknown> = {
        Code: item.code || "",
        "Item Name": item.name,
        Group: item.stockGroupName || "",
      };
      for (const m of pd.masters) {
        const price = pd.masterPriceFor(item, m.id);
        row[m.name] = price && parseFloat(price) > 0 ? parseFloat(price) : "";
      }
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Price List");
    const dateStr = toIsoLocalDate(new Date());
    await XLSX.writeFile(wb, `price_list_template_${dateStr}.xlsx`);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImportError(null);
    try {
      const { read, utils } = await import("@/lib/excelHelper");
      const wb = await read(file);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = utils.sheet_to_json(ws, { defval: "" });
      if (rawRows.length === 0) {
        pd.toast({
          title: t("pos.usePosPriceListEditing.emptyFile"),
          description: t("pos.usePosPriceListEditing.theFileHasNoDataRows"),
          variant: "destructive",
        });
        return;
      }

      // Build locationName → locationId map from current masters
      const nameToId = new Map<string, number>();
      for (const m of pd.masters) nameToId.set(m.name.toLowerCase().trim(), m.id);
      const locationCols = Object.keys(rawRows[0]).filter((col) => nameToId.has(col.toLowerCase().trim()));
      if (locationCols.length === 0) {
        pd.toast({
          title: t("pos.usePosPriceListEditing.noLocationColumnsFound"),
          description: t("pos.usePosPriceListEditing.makeSureYouReUploadingThe"),
          variant: "destructive",
        });
        return;
      }

      const preview = buildPriceImportPreview(rawRows, locationCols, nameToId);
      if (preview.length === 0) {
        pd.toast({
          title: t("pos.usePosPriceListEditing.noPricesToUpdate"),
          description: t("pos.usePosPriceListEditing.allPriceCellsInTheFile"),
          variant: "destructive",
        });
        return;
      }
      setImportPreview(preview);
      setImportDialogOpen(true);
    } catch (err) {
      pd.toast({
        title: t("pos.usePosPriceListEditing.couldNotReadFile"),
        description: getErrorDetails(err).optionalMessage || "Make sure it is a valid .xlsx file.",
        variant: "destructive",
      });
    }
  };

  const handleImportSubmit = async () => {
    if (importPreview.length === 0 || !pd.recordChanges.allowed) return;
    setImporting(true);
    try {
      const prices: { barcode: string; sellingPrice: string; locationId: number }[] = [];
      for (const item of importPreview) {
        for (const c of item.changes) {
          prices.push({ barcode: item.barcode, sellingPrice: c.price, locationId: c.locationId });
        }
      }
      const res = await apiRequest("POST", "/api/stock-items/bulk-update-prices", { prices });
      const data = await res.json();
      pd.toast({
        title: t("pos.usePosPriceListEditing.priceListUploaded"),
        description: data.message || `Updated ${importPreview.length} items.`,
      });
      setImportDialogOpen(false);
      setImportPreview([]);
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list-by-masters"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list", pd.selectedLocationId] });
    } catch (err) {
      pd.toast({
        title: t("pos.usePosPriceListEditing.uploadFailed"),
        description: getErrorDetails(err).message || "Something went wrong.",
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  };
  return {
    pd,
    commitEdit,
    cancelEdit,
    handleKeyDown,
    handleBlur,
    showCostPrice,
    setExporting,
    exporting,
    setImportDialogOpen,
    importDialogOpen,
    importing,
    setImportPreview,
    importPreview,
    setImportError,
    importError,
    importFileRef,
    downloadTemplate,
    handleImportFile,
    handleImportSubmit,
  };
}
