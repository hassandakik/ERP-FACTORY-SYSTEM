import { useSaveAction } from "@/hooks/use-save-action";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
// Extracted from ./useFactorySettingsModel.ts to keep that module under the source-size cap.
import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactorySettingsData, Location, PersistenceOptions } from "./types";
import { defaultSettings } from "./utils";
import { type FactoryCompanyUiSettings, factoryRenameDefaults } from "@shared/factoryUiDefaults";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/** The settings in `edited` that differ from `before`. */
function changedSince(before: FactorySettingsData, edited: FactorySettingsData): Partial<FactorySettingsData> {
  const original = new Map<string, unknown>(Object.entries(before));
  return Object.fromEntries(Object.entries(edited).filter(([key, value]) => original.get(key) !== value));
}

function bulkFactorySettings(data?: FactorySettingsData) {
  if (!data) return defaultSettings;
  const {
    automaticPriorityPrintingEnabled: _automaticMode,
    monthlyProductionRowOrder: _rowOrder,
    doubleStickerExcludedIds: _doubleStickerExcludedIds,
    doubleStickerProductIds: _doubleStickerProductIds,
    doubleStickerColorSlugs: _doubleStickerColorSlugs,
    ...bulkSettings
  } = data as FactorySettingsData & {
    automaticPriorityPrintingEnabled?: boolean;
    monthlyProductionRowOrder?: unknown;
    doubleStickerExcludedIds?: unknown;
    doubleStickerProductIds?: unknown;
    doubleStickerColorSlugs?: unknown;
  };
  return { ...defaultSettings, ...bulkSettings };
}

export function useFactorySettingsPersistence({
  selectedCompany,
  setCodePrefix,
  setFindStr,
  setRenamePreview,
  setReplaceStr,
  setSettings,
  settings,
}: PersistenceOptions) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { data: locations } = useQuery<Location[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const {
    data,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery<FactorySettingsData & FactoryCompanyUiSettings>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  useEffect(() => {
    // Never carry editable rename input or preview from one company to another.
    const defaults = factoryRenameDefaults();
    setCodePrefix(defaults.codePrefix);
    setFindStr(defaults.find);
    setReplaceStr(defaults.replace);
    setRenamePreview(null);
  }, [selectedCompany?.id, setCodePrefix, setFindStr, setRenamePreview, setReplaceStr]);

  // The automatic allocation flag has its own protected editor and must
  // never leak into the generic bulk settings Save payload.
  // The bulk settings as last saved, so the page can show unsaved changes and discard them.
  const savedSettings = useMemo<FactorySettingsData>(() => {
    return bulkFactorySettings(data);
  }, [data]);

  useEffect(() => {
    if (data) {
      // Select company-specific rename UI default only if the existing settings API provides it.
      // Never write a legacy default to stock codes or backfill database settings.
      setCodePrefix(factoryRenameDefaults(data).codePrefix);
      setFindStr(factoryRenameDefaults(data).find);
      setReplaceStr(factoryRenameDefaults(data).replace);
      setRenamePreview(null);
    }
  }, [data, setCodePrefix, setFindStr, setRenamePreview, setReplaceStr]);

  // Saving something else on this page (a WhatsApp group, automatic printing) reloads the settings.
  // Switches the user has changed but not saved yet must survive that.
  const loaded = useRef<{ companyId?: number; saved: FactorySettingsData } | null>(null);
  useEffect(() => {
    if (!data) return;
    const companyId = selectedCompany?.id;
    const before = loaded.current?.companyId === companyId ? loaded.current?.saved : undefined;
    loaded.current = { companyId, saved: savedSettings };
    setSettings((edited) => (before ? { ...savedSettings, ...changedSince(before, edited) } : savedSettings));
  }, [data, savedSettings, selectedCompany?.id, setSettings]);

  const mutation = useSaveAction({
    mutationFn: async (updated: FactorySettingsData) => {
      const res = await factoryApiRequest("PUT", API.factory.settings.path, updated);
      return res.json();
    },
    invalidate: [[API.factory.settings.path]],
    success: { title: t("factory-setup.settingsSaved"), description: t("factory-setup.factorySettingsHaveBeen") },
    errorTitle: t("factory-setup.saveFailed"),
  });

  const handleToggle = (key: keyof FactorySettingsData) => {
    setSettings((previous) => ({ ...previous, [key]: !previous[key] }));
  };

  const handleNumberChange = (key: keyof FactorySettingsData, value: string) => {
    setSettings((previous) => ({ ...previous, [key]: parseFloat(value) || 0 }));
  };

  const handleSave = () => mutation.mutate(settings);
  const isDirty = useUnsavedEdits(
    Boolean(data) && JSON.stringify(settings) !== JSON.stringify(savedSettings),
    mutation.isPending
  );
  const handleReset = () => setSettings(savedSettings);
  return {
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    loadError,
    retryLoad: () => void refetch(),
    locations,
    mutation,
  };
}
