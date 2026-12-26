// Extracted from ./useFactorySettingsModel.ts to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactorySettingsData, RenamePreviewItem } from "./types";
import { defaultSettings } from "./utils";
import { factoryRenameDefaults } from "@shared/factoryUiDefaults";
import { useCompany } from "@/contexts/CompanyContext";
import type { OcContainer, BaleValidationResult } from "./factorySettingsMaintenanceTypes";
import { API } from "@/lib/api/endpoints";
import { uploadBaleProducts } from "../../../lib/factory/factorysettings/uploadBaleProducts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

function excelImportMessage(data: { created: number; updated: number; categoriesCreated: number }) {
  return {
    title: factorySetupText("factory-setup.excelImportComplete"),
    description: factorySetupText("factory-setup.updatedCreated", {
      updated: String(data.updated),
      created: String(data.created),
      value: String(
        data.categoriesCreated > 0
          ? factorySetupText("factory-setup.categoriesCreated", { categoriesCreated: String(data.categoriesCreated) })
          : ""
      ),
    }),
  };
}

export function useFactorySettingsMaintenanceTools() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");
  const [settings, setSettings] = useState<FactorySettingsData>(defaultSettings);

  const initialRenameDefaults = factoryRenameDefaults();
  const [codePrefix, setCodePrefix] = useState(initialRenameDefaults.codePrefix);
  const [findStr, setFindStr] = useState(initialRenameDefaults.find);
  const [replaceStr, setReplaceStr] = useState(initialRenameDefaults.replace);
  const [renamePreview, setRenamePreview] = useState<RenamePreviewItem[] | null>(null);

  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelResult, setExcelResult] = useState<{
    created: number;
    updated: number;
    categoriesCreated: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [baleImportFile, setBaleImportFile] = useState<File | null>(null);
  const [baleImportResult, setBaleImportResult] = useState<{
    totalBalesCreated: number;
    skippedRows: number;
    skippedDetails: string[];
  } | null>(null);
  const baleFileInputRef = useRef<HTMLInputElement>(null);
  const [baleImportLocationId, setBaleImportLocationId] = useState("");
  const [baleValidationResult, setBaleValidationResult] = useState<BaleValidationResult | null>(null);

  const [ocPreview, setOcPreview] = useState<OcContainer[] | null>(null);
  const [ocFixResult, setOcFixResult] = useState<{ fixed: number } | null>(null);

  const ocPreviewMutation = useMutation({
    mutationFn: async () => {
      const res = await factoryApiRequest("GET", "/api/factory/admin/other-charges-currency-preview");
      return res.json() as Promise<{ containers: OcContainer[] }>;
    },
    onSuccess: (data) => {
      setOcPreview(data.containers);
      setOcFixResult(null);
      if (data.containers.length === 0) {
        toast({ title: t("factory-setup.allClear"), description: t("factory-setup.noOtherChargesFound") });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.previewFailed") }),
  });

  const ocFixMutation = useSaveAction({
    mutationFn: async (containerIds: number[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/admin/fix-other-charges-currency", { containerIds });
      return res.json() as Promise<{ fixed: number }>;
    },
    invalidate: [
      ["/api/reports/net-profit-statement"],
      ["/api/stats/net-profit"],
      [API.factory.daybook.path],
      [API.factory.containers.path],
    ],
    success: (data) => ({
      title: t("factory-setup.fixed"),
      description: t("factory-setup.containerSRePosted", { fixed: String(data.fixed) }),
    }),
    onSaved: (data) => {
      setOcFixResult(data);
      setOcPreview(null);
    },
    errorTitle: t("factory-setup.fixFailed"),
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      const res = await factoryApiRequest("POST", "/api/factory/bale-products/bulk-rename-preview", {
        codePrefix,
        find: findStr,
        replace: replaceStr,
      });
      return res.json();
    },
    onSuccess: (data: { total: number; matches: RenamePreviewItem[] }) => {
      setRenamePreview(data.matches);
      if (data.matches.length === 0) {
        toast({
          title: t("factory-setup.noMatches"),
          description: t("factory-setup.foundProductsWithCode", {
            total: String(data.total),
            codePrefix: String(codePrefix),
            findStr: String(findStr),
          }),
        });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.previewFailed") }),
  });

  const applyMutation = useSaveAction({
    mutationFn: async (items: RenamePreviewItem[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/bale-products/bulk-rename-apply", { items });
      return res.json();
    },
    invalidate: [[API.factory.baleProducts.path]],
    success: (data: { updated: number }) => ({
      title: t("factory-setup.renamedSuccessfully"),
      description: t("factory-setup.productNameSUpdated", { updated: String(data.updated) }),
    }),
    onSaved: () => setRenamePreview(null),
    errorTitle: t("factory-setup.renameFailed"),
  });

  const excelUploadMutation = useSaveAction({
    mutationFn: uploadBaleProducts,
    invalidate: [[API.factory.baleProducts.path]],
    success: excelImportMessage,
    onSaved: (data: { created: number; updated: number; categoriesCreated: number }) => {
      setExcelResult(data);
      setExcelFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    errorTitle: t("factory-setup.importError"),
  });

  const baleValidateMutation = useMutation({
    mutationFn: createBaleValidateRequest({ t }),
    onSuccess: (data) => {
      setBaleValidationResult(data);
      setBaleImportResult(null);
      if (data.validRows.length === 0) {
        toast({
          title: t("factory-setup.noValidRows"),
          description: t("factory-setup.allRowsWereSkipped", { totalRows: String(data.totalRows) }),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("factory-setup.validationComplete"),
          description: t("factory-setup.rowSReadyTo", {
            count: String(data.validRows.length),
            totalBales: String(data.totalBales),
            totalWeight: String(data.totalWeight.toFixed(1)),
          }),
        });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.validationError") }),
  });

  const baleImportMutation = useSaveAction({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      if (baleImportLocationId) formData.append("locationId", baleImportLocationId);
      const res = await fetch("/api/factory/bales/import-excel", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || t("factory-setup.uploadFailed"));
      }
      return res.json();
    },
    invalidate: [{ queryKey: [API.factory.bales.path], refetchType: "active" }],
    success: createBaleImportSuccess({ t }),
    onSaved: (data: { totalBalesCreated: number; skippedRows: number; skippedDetails: string[] }) => {
      setBaleImportResult(data);
      setBaleValidationResult(null);
      setBaleImportFile(null);
      if (baleFileInputRef.current) baleFileInputRef.current.value = "";
    },
    errorTitle: t("factory-setup.importError"),
  });
  return {
    applyMutation,
    baleFileInputRef,
    baleImportFile,
    baleImportLocationId,
    baleImportMutation,
    baleImportResult,
    baleValidateMutation,
    baleValidationResult,
    codePrefix,
    excelFile,
    excelResult,
    excelUploadMutation,
    fileInputRef,
    findStr,
    isDeveloper,
    ocFixMutation,
    ocFixResult,
    ocPreview,
    ocPreviewMutation,
    previewMutation,
    renamePreview,
    replaceStr,
    selectedCompany,
    setBaleImportFile,
    setBaleImportLocationId,
    setBaleImportResult,
    setBaleValidationResult,
    setCodePrefix,
    setExcelFile,
    setExcelResult,
    setFindStr,
    setRenamePreview,
    setReplaceStr,
    setSettings,
    settings,
    toast,
  };
}

function createBaleValidateRequest({ t }: { t: typeof factorySetupText }) {
  return async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/factory/bales/validate-import", {
      method: "POST",
      body: formData,
      credentials: "include",
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.message || t("factory-setup.validationFailed"));
    }
    return res.json();
  };
}

function createBaleImportSuccess({ t }: { t: typeof factorySetupText }) {
  return (data: { totalBalesCreated: number; skippedRows: number; skippedDetails: string[] }) => ({
    title: t("factory-setup.baleImportComplete"),
    description: t("factory-setup.baleSCreated", {
      totalBalesCreated: String(data.totalBalesCreated),
      value: String(
        data.skippedRows > 0 ? t("factory-setup.rowSSkipped2", { skippedRows: String(data.skippedRows) }) : ""
      ),
    }),
  });
}
