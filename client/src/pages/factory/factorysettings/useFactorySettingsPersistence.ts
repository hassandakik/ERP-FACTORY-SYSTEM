import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
// Extracted from ./useFactorySettingsModel.ts to keep that module under the source-size cap.
import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import type { FactorySettingsData, Location, PersistenceOptions } from "./types";
import { defaultSettings } from "./utils";
import { type FactoryCompanyUiSettings, factoryRenameDefaults } from "@shared/factoryUiDefaults";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";

/** The settings in `edited` that differ from `before`. */
function changedSince(before: FactorySettingsData, edited: FactorySettingsData): Partial<FactorySettingsData> {
  const original = new Map<string, unknown>(Object.entries(before));
  return Object.fromEntries(Object.entries(edited).filter(([key, value]) => original.get(key) !== value));
}

export function useFactorySettingsPersistence({
  selectedCompany,
  setCodePrefix,
  setFindStr,
  setRenamePreview,
  setReplaceStr,
  setSettings,
  settings,
  toast,
}: PersistenceOptions) {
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
    if (!data) return defaultSettings;
    const {
      automaticPriorityPrintingEnabled: _automaticMode,
      monthlyProductionRowOrder: _rowOrder,
      ...bulkSettings
    } = data as FactorySettingsData & {
      automaticPriorityPrintingEnabled?: boolean;
      monthlyProductionRowOrder?: unknown;
    };
    return { ...defaultSettings, ...bulkSettings };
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

  const mutation = useMutation({
    mutationFn: async (updated: FactorySettingsData) => {
      const res = await factoryApiRequest("PUT", API.factory.settings.path, updated);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.settings.path] });
      toast({ title: "Settings saved", description: "Factory settings have been updated successfully." });
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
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
