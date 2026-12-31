// Extracted from ./SpSetupPanel.tsx
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { hasCompanyRule } from "@shared/companyRules";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type GoldenCoastSetupStatus, type SpSetupStatus, type SetupConfirmationPayload } from "./SpSetupPanelParts";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog, spText } from "@/i18n/catalog/sp";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface SetupResult {
  created?: string[];
  repairedSupplierVoucherLinks?: number;
}

/** What the setup created or repaired; blank when nothing changed. */
function setupChanges(data: SetupResult) {
  const messages: string[] = [];
  if (data.created?.length) messages.push(spText("sp.created", { created: String(data.created.join(", ")) }));
  if (data.repairedSupplierVoucherLinks) {
    messages.push(
      spText("sp.repairedGoodsOtwVoucher", {
        count: Number(data.repairedSupplierVoucherLinks),
        repairedSupplierVoucherLinks: String(data.repairedSupplierVoucherLinks),
      })
    );
  }
  return messages.join(" ");
}

/** Readiness of the Golden Coast module; asked only where the module is on. */
function useGoldenCoastStatus() {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const hasGoldenCoast = hasCompanyRule(selectedCompany, "golden_coast");
  const goldenCoastStatus = useQuery<GoldenCoastSetupStatus>({
    queryKey: ["/api/sp/setup/golden-coast/status"],
    enabled: hasGoldenCoast,
  });
  const goldenCoastBase = goldenCoastStatus.data;
  const parentCompanyId = Number(goldenCoastBase?.phase13?.parentCompanyId ?? 0);
  const scopedGoldenCoastStatusUrl =
    parentCompanyId > 0 ? `/api/sp/setup/golden-coast/status?targetCompanyId=${parentCompanyId}` : "";
  const { data: goldenCoastScoped } = useQuery<GoldenCoastSetupStatus>({
    queryKey: [scopedGoldenCoastStatusUrl],
    enabled: parentCompanyId > 0,
    retry: false,
  });
  return { hasGoldenCoast, goldenCoastStatus, goldenCoastBase, scopedGoldenCoastStatusUrl, goldenCoastScoped };
}

export function useSpSetupPanelState() {
  const { t } = useModuleTranslation(spCatalog);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const spStatus = useQuery<SpSetupStatus>({ queryKey: ["/api/sp/setup/status"] });
  const { hasGoldenCoast, goldenCoastStatus, goldenCoastBase, scopedGoldenCoastStatusUrl, goldenCoastScoped } =
    useGoldenCoastStatus();

  const setupMutation = useSaveAction({
    mutationFn: async (payload: SetupConfirmationPayload) => {
      const response = await apiRequest("POST", "/api/sp/setup", payload);
      return response.json();
    },
    invalidate: [["/api/sp/setup/status"], [API.ledgerAccounts.list.path]],
    success: (data) => ({
      title: t("sp.supplierPartnerSetupComplete"),
      description: setupChanges(data) || t("sp.accountsWarehouseAndSupplier"),
    }),
    errorTitle: t("sp.saveFailed"),
  });

  const goldenCoastMutation = useMutation({
    mutationFn: async (payload: SetupConfirmationPayload) => {
      const response = await apiRequest("POST", "/api/sp/setup/golden-coast", payload);
      return response.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/setup/status"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/setup/golden-coast/status"] });
      if (scopedGoldenCoastStatusUrl) {
        void queryClient.invalidateQueries({ queryKey: [scopedGoldenCoastStatusUrl] });
      }
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });

      const messages: string[] = [];
      if (data.created?.length > 0)
        messages.push(t("sp.createdBalanceSheetAccount", { count: String(data.created.length) }));
      if (data.repaired?.length > 0)
        messages.push(t("sp.repairedBalanceSheetAccount", { count: String(data.repaired.length) }));
      if (data.settingsChanged?.length > 0)
        messages.push(t("sp.bound", { settingsChanged: String(data.settingsChanged.join(", ")) }));
      const intercompanyChanges = (data.intercompanyChanges ?? []).filter(
        (item: { action?: string }) => item.action && item.action !== "none"
      );
      if (intercompanyChanges.length > 0) {
        messages.push(t("sp.provisionedRepairedGoldenCoast", { count: String(intercompanyChanges.length) }));
      }

      toast({
        title: t("sp.goldenCoastSetupComplete"),
        description: messages.join(" ") || t("sp.goldenCoastAndHadi"),
      });
    },
    onError: saveErrorToast(toast, { title: t("sp.saveFailed") }),
  });
  return {
    hasGoldenCoast,
    isSpStatusLoading: spStatus.isLoading,
    status: spStatus.data,
    isGoldenCoastStatusLoading: goldenCoastStatus.isLoading,
    isStatusError: spStatus.isLoadingError || goldenCoastStatus.isLoadingError,
    refetchStatus: () => Promise.all([spStatus.refetch(), ...(hasGoldenCoast ? [goldenCoastStatus.refetch()] : [])]),
    goldenCoastBase,
    goldenCoastScoped,
    setupMutation,
    goldenCoastMutation,
  };
}
