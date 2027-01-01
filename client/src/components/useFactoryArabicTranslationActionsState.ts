// Extracted from ./FactoryArabicTranslationActions.tsx
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog, productNamesText } from "@/i18n/catalog/product-names";
import { useSaveAction } from "@/hooks/use-save-action";

export type FactoryArabicImportMode = "fill-missing" | "replace-existing";

type PreviewStatus = "update" | "unchanged" | "unknown" | "duplicate" | "invalid" | "category-conflict" | "ambiguous";

export interface TranslationPreviewRow {
  rowNumber: number;
  articleCode: string;
  status: PreviewStatus;
  reasons: string[];
}

interface TranslationPreview {
  totalRows: number;
  matchedProducts: number;
  unchangedRows: number;
  rowsToApply: number;
  productsToUpdate: number;
  categoriesToUpdate: number;
  unknownArticleCodes: string[];
  duplicateArticleCodes: string[];
  ambiguousArticleCodes: string[];
  blankOrInvalidArabicNames: number;
  categoryConflicts: number;
  blocked: boolean;
  previewToken: string;
  rows: TranslationPreviewRow[];
}

async function permissionProbe(path: string): Promise<boolean> {
  const response = await fetch(path, {
    credentials: "include",
    cache: "no-store",
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error(productNamesText("product-names.permissionCheckFailed"));
  return true;
}

async function downloadResponse(response: Response, fallbackName: string): Promise<void> {
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || productNamesText("product-names.downloadFailed"));
  }
  const blob = await response.blob();
  if (blob.size === 0) throw new Error(productNamesText("product-names.theServerReturnedAn"));
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  const fileName = match ? decodeURIComponent(match[1].replace(/"/g, "")) : fallbackName;
  downloadBlob(blob, fileName);
}

function createFormData(file: File, mode: FactoryArabicImportMode, previewToken?: string): FormData {
  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);
  if (previewToken) form.append("previewToken", previewToken);
  return form;
}

/** Every list that shows an Arabic product or category name. */
const TRANSLATED_LISTS = [
  [API.factory.baleProducts.path],
  [API.factory.categories.path],
  ["/api/factory/bale-products/lookup"],
  ["/api/bale-products"],
];

const arabicImportSchema = z.object({
  file: z.custom<File | null>(),
  mode: z.custom<FactoryArabicImportMode>(),
});

export function useFactoryArabicTranslationActionsState() {
  const { t } = useModuleTranslation(productNamesCatalog);
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(arabicImportSchema, { file: null, mode: "fill-missing" });
  const [file, setFile] = useFormDialogValue(form, "file");
  const [mode, setMode] = useFormDialogValue(form, "mode");
  const [preview, setPreview] = useState<TranslationPreview | null>(null);
  const [exporting, setExporting] = useState(false);
  const recordChanges = useExistingRecordChangeAccess();

  const { data: canImport = false } = useQuery({
    queryKey: ["/api/factory/bale-products/arabic-import/capabilities/import"],
    queryFn: () => permissionProbe("/api/factory/bale-products/arabic-import/capabilities/import"),
    retry: false,
    staleTime: 60_000,
  });
  const { data: canExport = false } = useQuery({
    queryKey: ["/api/factory/bale-products/arabic-import/capabilities/export"],
    queryFn: () => permissionProbe("/api/factory/bale-products/arabic-import/capabilities/export"),
    retry: false,
    staleTime: 60_000,
  });

  const resetSelection = () => {
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const previewMutation = useSaveAction({
    mutationFn: async () => {
      if (!file) throw new Error(productNamesText("product-names.chooseAnXlsxWorkbook"));
      const response = await fetch("/api/factory/bale-products/arabic-import/preview", {
        method: "POST",
        credentials: "include",
        body: createFormData(file, mode),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || productNamesText("product-names.previewFailed"));
      return payload as TranslationPreview;
    },
    onSaved: setPreview,
    errorTitle: t("product-names.previewFailed"),
  });

  const applyMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!file || !preview) {
        throw new Error(productNamesText("product-names.previewTheWorkbookBefore"));
      }
      if (preview.blocked) {
        throw new Error(productNamesText("product-names.resolveDuplicateArticleCodes"));
      }
      const response = await fetch("/api/factory/bale-products/arabic-import/apply", {
        method: "POST",
        credentials: "include",
        body: createFormData(file, mode, preview.previewToken),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.preview?.previewToken) {
          setPreview(payload.preview as TranslationPreview);
        }
        throw new Error(payload.message || productNamesText("product-names.importFailed"));
      }
      return payload;
    },
    invalidate: TRANSLATED_LISTS,
    waitForRefresh: true,
    success: (result) => ({
      title: t("product-names.arabicTranslations"),
      description: t("product-names.productsCategoriesChanged", {
        count: String(result.changedProductIds?.length || 0),
        count2: result.changedCategoryIds?.length || 0,
      }),
    }),
    onSaved: () => {
      setOpen(false);
      resetSelection();
    },
    errorTitle: t("product-names.importFailed"),
  });

  const exportTemplate = async () => {
    setExporting(true);
    try {
      await downloadResponse(
        await fetch("/api/factory/bale-products/arabic-template", {
          credentials: "include",
          cache: "no-store",
        }),
        "factory-arabic-names-template.xlsx"
      );
    } catch (error) {
      toast({ title: t("product-names.exportFailed"), description: (error as Error).message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  const downloadErrors = async () => {
    if (!file) return;
    try {
      await downloadResponse(
        await fetch("/api/factory/bale-products/arabic-import/errors", {
          method: "POST",
          credentials: "include",
          body: createFormData(file, mode),
        }),
        "factory-arabic-import-errors.xlsx"
      );
    } catch (error) {
      toast({ title: t("product-names.exportFailed"), description: (error as Error).message, variant: "destructive" });
    }
  };
  return {
    form,
    toast,
    inputRef,
    setOpen,
    open,
    setFile,
    file,
    mode,
    setMode,
    preview,
    setPreview,
    exporting,
    recordChanges,
    canImport,
    canExport,
    resetSelection,
    previewMutation,
    applyMutation,
    exportTemplate,
    downloadErrors,
  };
}
