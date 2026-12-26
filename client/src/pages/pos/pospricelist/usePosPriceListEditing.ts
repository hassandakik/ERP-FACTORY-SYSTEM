// Extracted from ./usePosPriceListModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { MasterItem, POSPriceListProps, PriceEdit } from "./types";
import { usePosPriceListDataModel } from "./usePosPriceListDataModel";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
const usePosTranslation = () => useModuleTranslation(posCatalog);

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

/** A price cell of an uploaded sheet: null when blank or zero (nothing to change), undefined when unreadable. */
function readPriceCell(raw: unknown): string | null | undefined {
  const text = String(raw ?? "").trim();
  if (text === "") return null;
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, "") : text;
  if (!/^(\d+(\.\d*)?|\.\d+)(e-?\d+)?$/i.test(plain)) return undefined;
  const price = Number(plain);
  return price > 0 ? price.toFixed(2) : null;
}

type UnreadablePrice = { row: string; column: string; value: string };

/** Why an uploaded sheet changes nothing: a price it cannot read, or no price at all. */
function emptyImportMessage(t: ReturnType<typeof usePosTranslation>["t"], unreadable: UnreadablePrice | null) {
  return unreadable
    ? {
        title: t("pos.usePosPriceListEditing.invalidPrice"),
        description: t("pos.usePosPriceListEditing.unreadablePrice", unreadable),
      }
    : {
        title: t("pos.usePosPriceListEditing.noPricesToUpdate"),
        description: t("pos.usePosPriceListEditing.allPriceCellsInTheFile"),
      };
}

/** Moving through the cells saves only what was typed, so a base price is not stored as a location price. */
const wasTyped = (edit: PriceEdit | null) => !!edit && edit.value.trim() !== edit.opened;

/** The readable price changes of one row, or the first cell that is not a price. */
function readPriceRow(row: Record<string, unknown>, columns: { name: string; locationId: number }[]) {
  const changes: ImportPreviewRow["changes"] = [];
  for (const { name, locationId } of columns) {
    const price = readPriceCell(row[name]);
    if (price === undefined) return { changes, unreadable: { column: name, value: String(row[name]) } };
    if (price) changes.push({ locationId, locationName: name, price });
  }
  return { changes, unreadable: null };
}

/** The sheet's price columns, each with the location it is named after. */
const priceColumns = (names: string[], nameToId: Map<string, number>) =>
  names.flatMap((name) => {
    const locationId = nameToId.get(name.toLowerCase().trim());
    return locationId === undefined ? [] : [{ name, locationId }];
  });

/** Turn uploaded sheet rows into the per-item location price changes the dialog previews. */
function buildPriceImportPreview(
  rawRows: Record<string, unknown>[],
  locationCols: string[],
  nameToId: Map<string, number>
): { preview: ImportPreviewRow[]; unreadable: UnreadablePrice | null } {
  const columns = priceColumns(locationCols, nameToId);
  const preview: ImportPreviewRow[] = [];
  for (const [index, row] of rawRows.entries()) {
    const barcode = String(row["Code"] || "").trim();
    const name = String(row["Item Name"] || "").trim();
    if (!barcode) continue;
    const { changes, unreadable } = readPriceRow(row, columns);
    // Row 1 of the sheet holds the headings.
    if (unreadable) return { preview: [], unreadable: { row: String(index + 2), ...unreadable } };
    if (changes.length > 0) preview.push({ barcode, name, changes });
  }
  return { preview, unreadable: null };
}

export function usePosPriceListEditing({ posUser }: Pick<POSPriceListProps, "posUser">) {
  const { t } = usePosTranslation();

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

  const commitTypedEdit = () => wasTyped(pd.editingItem) && commitEdit();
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
      commitTypedEdit();
      pd.navigateEdit(vertical);
      return;
    }
    const horizontal = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : null;
    if (horizontal) {
      e.preventDefault();
      pd.skipBlurSaveRef.current = true;
      commitTypedEdit();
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
    if (!wasTyped(current) || isNaN(parseFloat(val))) {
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

      const { preview, unreadable } = buildPriceImportPreview(rawRows, locationCols, nameToId);
      if (preview.length === 0) {
        pd.toast({ ...emptyImportMessage(t, unreadable), variant: "destructive" });
        return;
      }
      setImportPreview(preview);
      setImportDialogOpen(true);
    } catch (err) {
      pd.toast({
        title: t("pos.usePosPriceListEditing.couldNotReadFile"),
        description: getErrorDetails(err).optionalMessage || posText("pos.makeSureItIs"),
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
        description: data.message || posText("pos.updatedItems", { count: String(importPreview.length) }),
      });
      setImportDialogOpen(false);
      setImportPreview([]);
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list-by-masters"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list", pd.selectedLocationId] });
    } catch (err) {
      pd.toast({
        title: t("pos.usePosPriceListEditing.uploadFailed"),
        description: getErrorDetails(err).message || posText("pos.somethingWentWrong"),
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
