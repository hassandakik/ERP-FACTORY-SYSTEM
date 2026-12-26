// Extracted from ./IntercompanyPosTab.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { type Company, type LedgerAccount } from "@shared/schema";
import type { SettingsIntercompanyPosConfig } from "./settingsTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog, settingsPreferencesText } from "@/i18n/catalog/settings-preferences";
import { saveErrorToast } from "@/lib/saveErrorToast";

async function fetchDestinationAccounts(destCompanyId: string): Promise<LedgerAccount[]> {
  if (!destCompanyId) return [];
  const res = await fetch(`/api/intercompany-pos-config/dest-accounts?companyId=${destCompanyId}`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(settingsPreferencesText("settings-preferences.failedToLoadDest"));
  return res.json();
}

export function useIntercompanyPosTabState() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();

  // Current config
  const { data: config, isLoading: configLoading } = useQuery<SettingsIntercompanyPosConfig>({
    queryKey: ["/api/intercompany-pos-config", selectedCompany?.id],
  });

  // All companies (for dest company dropdown)
  const { data: allCompanies = [] } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
  });

  // Current company accounts (source interco account)
  const { data: srcAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.list.path, selectedCompany?.id],
  });

  const [destCompanyId, setDestCompanyId] = useState<string>("");
  const [sourceIntercoAccountId, setSourceIntercoAccountId] = useState<string>("");
  const [destIntercoAccountId, setDestIntercoAccountId] = useState<string>("");
  const [enabled, setEnabled] = useState(true);
  const [skipSourceVoucher, setSkipSourceVoucher] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // Dest company accounts
  const { data: destAccounts = [], isLoading: destAccountsLoading } = useQuery<LedgerAccount[]>({
    queryKey: ["/api/intercompany-pos-config/dest-accounts", destCompanyId],
    queryFn: () => fetchDestinationAccounts(destCompanyId),
    enabled: !!destCompanyId,
  });

  // Populate form when config loads
  useEffect(() => {
    if (config && !initialized) {
      setDestCompanyId(String(config.destCompanyId ?? ""));
      setSourceIntercoAccountId(String(config.sourceIntercoAccountId ?? ""));
      setDestIntercoAccountId(String(config.destIntercoAccountId ?? ""));
      setEnabled(config.enabled ?? true);
      setSkipSourceVoucher(config.skipSourceVoucher ?? false);
      setInitialized(true);
    }
    if (!config && !configLoading && !initialized) {
      setInitialized(true);
    }
  }, [config, configLoading, initialized]);

  // Accounts belong to one company, so choosing another company clears the account.
  // Only a choice does this: loading the saved setup must keep its account.
  const chooseDestCompany = (companyId: string) => {
    if (companyId === destCompanyId) return;
    setDestCompanyId(companyId);
    setDestIntercoAccountId("");
  };

  const saveMutation = useSaveAction({
    mutationFn: async () => {
      const res = await fetch("/api/intercompany-pos-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          destCompanyId: parseInt(destCompanyId),
          sourceIntercoAccountId: parseInt(sourceIntercoAccountId),
          destIntercoAccountId: parseInt(destIntercoAccountId),
          enabled,
          skipSourceVoucher,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message ?? settingsPreferencesText("settings-preferences.failedToSave"));
      }
      return res.json();
    },
    invalidate: [["/api/intercompany-pos-config"]],
    success: {
      title: t("settings-preferences.saved"),
      description: t("settings-preferences.intercompanyPosTransferConfig"),
    },
    errorTitle: t("settings-preferences.saveFailed"),
  });

  const [rebuildFrom, setRebuildFrom] = useState("");
  const [rebuildTo, setRebuildTo] = useState("");
  const rebuildMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/intercompany-pos-config/rebuild", {
        fromDate: rebuildFrom,
        toDate: rebuildTo,
      });
      return (await res.json()) as { datesChecked: number; datesRebuilt: number; failedDates: string[] };
    },
    onSuccess: (result) => {
      toast({
        title: result.failedDates.length
          ? t("settings-preferences.rebuildFinishedWithErrors")
          : t("settings-preferences.rebuildComplete"),
        description: result.failedDates.length
          ? t("settings-preferences.failedDates", { failedDates: String(result.failedDates.join(", ")) })
          : t("settings-preferences.ofDatesRebuilt", {
              datesRebuilt: String(result.datesRebuilt),
              datesChecked: String(result.datesChecked),
            }),
        variant: result.failedDates.length ? "destructive" : "default",
      });
    },
    onError: saveErrorToast(toast, { title: t("settings-preferences.updateFailed") }),
  });

  const otherCompanies = allCompanies.filter((c) => c.id !== selectedCompany?.id);
  const canSave = destCompanyId && sourceIntercoAccountId && destIntercoAccountId;
  return {
    configLoading,
    config,
    srcAccounts,
    destCompanyId,
    setDestCompanyId: chooseDestCompany,
    sourceIntercoAccountId,
    setSourceIntercoAccountId,
    destIntercoAccountId,
    setDestIntercoAccountId,
    enabled,
    setEnabled,
    skipSourceVoucher,
    setSkipSourceVoucher,
    destAccountsLoading,
    destAccounts,
    saveMutation,
    rebuildFrom,
    setRebuildFrom,
    rebuildTo,
    setRebuildTo,
    rebuildMutation,
    otherCompanies,
    canSave,
  };
}
