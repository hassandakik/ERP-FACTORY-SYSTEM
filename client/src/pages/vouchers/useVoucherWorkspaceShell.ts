// The Vouchers page shell: company, mode, POS, the edit deep link and the voucher-type
// navigation. Every tab reads these; none of them belong to one voucher editor.
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany, type Company } from "@/contexts/CompanyContext";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { getApiRequest, type AppMode } from "@/lib/factoryApi";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { isRetailManualVoucherTabHidden } from "@/lib/retailVoucherPolicy";
import type { ErpFeatureAccess } from "@/app/erpAccess";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { API } from "@/lib/api/endpoints";
import { ALL_VOUCHER_TABS, FACTORY_VOUCHER_HIDDEN_KEYS } from "../vouchersPageSupport";
import type { VoucherTab, VouchersProps } from "../vouchersPageSupport";
import { buildVoucherSidebarGroups, type VoucherSidebarGroup } from "./voucherSidebarGroups";
import { canOpenIntercompanyVoucherTransfer } from "./intercompanyTransferPolicy";
import { shouldShowFactoryVoucherTab } from "./factoryVoucherPolicy";

export interface VoucherWorkspaceShell {
  isPOS: boolean;
  posLocationId: number | null | undefined;
  appMode: AppMode;
  isFactoryMode: boolean;
  modePrefix: string;
  modeApiRequest: ReturnType<typeof getApiRequest>;
  selectedCompany: Company | null;
  isFactoryCompany: boolean;
  isRetailCompany: boolean;
  isPropertiesCompany: boolean;
  canUseIntercompanyVouchers: boolean;
  showOptionalDrafts: boolean;
  /** The `?edit=` deep link, parsed on each render. */
  voucherIdToEdit: number | null;
  visibleSidebarGroups: VoucherSidebarGroup[];
  visibleVoucherTabs: VoucherTab[];
  canShowVoucherTab: (tab: VoucherTab) => boolean;
  activeTab: VoucherTab;
  setActiveTab: (tab: VoucherTab) => void;
  setLocation: (path: string) => void;
}

/** Which voucher-type navigation items a company and mode may see. */
export function visibleVoucherSidebarGroups(options: {
  isFactoryMode: boolean;
  isRetailCompany: boolean;
  factoryHiddenTabs: string[];
}): VoucherSidebarGroup[] {
  // Retail is an ERP company: only hide manual entry types, not posted journals,
  // receipt/payment vouchers, stock movements, or automatic Retail accounting.
  // Filtering the source groups updates both mobile and desktop navigation.
  return buildVoucherSidebarGroups()
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!options.isFactoryMode ||
            shouldShowFactoryVoucherTab(
              item.key,
              options.factoryHiddenTabs,
              FACTORY_VOUCHER_HIDDEN_KEYS[item.key as VoucherTab]
            )) &&
          (!options.isRetailCompany || !isRetailManualVoucherTabHidden(item.key))
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function useVoucherWorkspaceShell(posUser: VouchersProps["posUser"]): VoucherWorkspaceShell {
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const isFactoryCompany = selectedCompany?.companyType === "factory";
  const isRetailCompany = selectedCompany?.companyType === "retail";
  const isPropertiesCompany = selectedCompany?.companyType === "properties";
  const canUseIntercompanyVouchers = canOpenIntercompanyVoucherTransfer(
    selectedCompany,
    Boolean(posUser),
    Boolean(new URLSearchParams(window.location.search).get("edit"))
  );
  const [, setLocation] = useLocation();
  const isPOS = !!posUser;
  const { data: erpPageAccess } = useQuery<ErpFeatureAccess>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, !isPOS && appMode === "erp"),
  });
  const showOptionalDrafts =
    !isPOS &&
    ((appMode === "factory" && isFactoryCompany) ||
      (appMode === "erp" &&
        !isRetailCompany &&
        (erpPageAccess?.fullAccess === true || erpPageAccess?.pageKeys.includes("optional_vouchers") === true)));

  const editParam = new URLSearchParams(window.location.search).get("edit");
  const voucherIdToEdit = editParam ? parseInt(editParam) : null;

  const isFactoryMode = appMode === "factory";
  const { data: factoryAccess } = useQuery<FactoryMyAccess>({
    queryKey: [API.factory.myAccess.path],
    staleTime: 5 * 60000,
    enabled: isFactoryMode && !isPOS,
  });
  const visibleSidebarGroups = visibleVoucherSidebarGroups({
    isFactoryMode,
    isRetailCompany,
    factoryHiddenTabs: factoryAccess?.hiddenCostFields ?? [],
  });
  const visibleVoucherTabs = visibleSidebarGroups.flatMap((group) => group.items.map((item) => item.key as VoucherTab));
  const canShowVoucherTab = (tab: VoucherTab) =>
    isPOS || (!isFactoryMode && !isRetailCompany) || visibleVoucherTabs.includes(tab);
  const effectiveVoucherTabs = (isFactoryMode || isRetailCompany) && !isPOS ? visibleVoucherTabs : ALL_VOUCHER_TABS;
  const [activeTab, setActiveTab] = useHubQueryState<VoucherTab>({
    key: "tab",
    allowedValues: effectiveVoucherTabs,
    knownValues: ALL_VOUCHER_TABS,
    defaultValue: visibleVoucherTabs[0] ?? "payment",
  });
  const modePrefix = useModePrefix();

  return {
    isPOS,
    posLocationId: posUser?.assignedLocationId,
    appMode,
    isFactoryMode,
    modePrefix,
    modeApiRequest,
    selectedCompany,
    isFactoryCompany,
    isRetailCompany,
    isPropertiesCompany,
    canUseIntercompanyVouchers,
    showOptionalDrafts,
    voucherIdToEdit,
    visibleSidebarGroups,
    visibleVoucherTabs,
    canShowVoucherTab,
    activeTab,
    setActiveTab,
    setLocation,
  };
}
