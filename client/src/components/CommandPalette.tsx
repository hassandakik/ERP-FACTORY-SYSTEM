import { visibleSections, factoryContext, resolveAccess } from "./commandPaletteAccess";

import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useState, useCallback, useMemo } from "react";
import { useLocation } from "wouter";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { LayoutDashboard, ShoppingCart, Settings, ArrowRight, Sparkles } from "lucide-react";
import { useAppMode } from "@/contexts/AppModeContext";
import { isRetailHiddenErpPath, useErpVisibleSections } from "@/components/AppSidebar";
import { useCompany } from "@/contexts/CompanyContext";
import { useFactoryVisibleSections } from "@/components/FactorySidebar";
import { getPropertiesVisibleNavSections } from "@/components/PropertiesSidebar";
import { canNavigateProperties, canUsePropertiesCapability } from "@/properties/config/propertiesNavigation";
import {
  ERP_ACCOUNTING_CONTEXT_ITEMS,
  ERP_CONTEXT_ITEMS,
  ERP_EXTRAS,
  ERP_HUB_TABS,
  FACTORY_ACCOUNTING_CONTEXT,
  FACTORY_CONTEXT_SEARCH,
  FACTORY_EXTRAS_ALWAYS,
  FACTORY_MAINTENANCE_CONTEXT,
  PROPERTIES_ACCOUNTING_CONTEXT,
  PROPERTIES_MAINTENANCE_CONTEXT,
  type CommandPaletteProps,
  type PageEntry,
} from "./CommandPaletteDESCRIPTIONS";
import {
  FACTORY_HUB_TABS,
  PROPERTIES_ADMIN_EXTRAS,
  PROPERTIES_DEVELOPER_EXTRAS,
  PROPERTIES_EXTRAS,
} from "./commandPaletteHubTabs";
import { adminPages, factoryAdminPages } from "./commandPaletteAdminPages";
import { posPages } from "./CommandPalettePosPages";
import { buildEntries, PaletteItem } from "./CommandPaletteParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";
import { panelsCatalog, panelsText } from "@/i18n/catalog/panels";

const intercompanyPages: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.intercompanyRequests2");
    },
    get description() {
      return panelsText("panels.reviewAndApproveIntercompany");
    },
    path: "/intercompany-requests",
    icon: ArrowRight,
  },
];
const retailPosPages: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.retailPos");
    },
    get description() {
      return panelsText("panels.retailCheckout");
    },
    path: "/retail/pos",
    icon: ShoppingCart,
  },
  {
    get label() {
      return panelsText("panels.mySettings");
    },
    get description() {
      return panelsText("panels.personalPreferences");
    },
    path: "/my-settings",
    icon: Settings,
  },
];

export function CommandPalette({
  open: externalOpen,
  onOpenChange: externalOnOpenChange,
  isPOS = false,
  hasErpAccess = true,
  hasFactoryAccess = false,
  hasPropertiesAccess = false,
  isAdminOwner = false,
  hotkeyEnabled = true,
  user,
}: CommandPaletteProps) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const { t } = useModuleTranslation(shellCatalog);
  const [internalOpen, setInternalOpen] = useState(false);
  const appMode = useAppMode();
  const [, setLocation] = useLocation();
  const shellRole = resolveAccess(user, appMode);
  const canSeeAdminCommands = hasRolePermission(shellRole, "system.admin");

  const isControlled = externalOpen !== undefined;
  const open = isControlled ? externalOpen : internalOpen;
  const setOpen = useCallback(
    (value: boolean) => {
      if (!isControlled) setInternalOpen(value);
      externalOnOpenChange?.(value);
    },
    [isControlled, externalOnOpenChange]
  );

  usePaletteHotkey(open, setOpen, isAdminOwner, hotkeyEnabled);

  const navigate = useCallback(
    (path: string) => {
      setOpen(false);
      setLocation(path);
    },
    [setOpen, setLocation]
  );
  const { selectedCompany } = useCompany();
  const resolveHasErpAccessPos = () => (hasErpAccess && !isPOS ? user : undefined);
  const erpVis = useErpVisibleSections(resolveHasErpAccessPos());
  const factoryVis = useFactoryVisibleSections(factoryContext(hasFactoryAccess, isPOS, user));

  const isRetailCompany = selectedCompany?.companyType === "retail";
  const {
    sections: erpSections,
    visiblePinnedItems: erpPinnedItems,
    visibleUtilityItems: erpUtilityItems,
    isItemVisible: erpIsItemVisible,
  } = erpVis;
  const {
    sections: factorySections,
    isPinnedVisible: factoryIsPinnedVisible,
    isHubTabVisible: factoryIsHubTabVisible,
  } = factoryVis;
  const erpPages = useMemo(
    () =>
      buildEntries(
        erpSections,
        [
          ...ERP_EXTRAS.filter((entry) => {
            if (entry.path === "/") return canSeeAdminCommands;
            return erpIsItemVisible({ title: entry.label, url: entry.path, icon: LayoutDashboard });
          }),
          // A link to one part of a composite hub must not disclose another
          // part that this user's actual ERP feature grants don't permit.
          ...ERP_HUB_TABS.filter((tab) => {
            if (isRetailCompany && isRetailHiddenErpPath(tab.path)) return false;
            const accessPath =
              tab.path === "/parties?tab=suppliers"
                ? "/suppliers"
                : tab.path === "/parties?tab=customers"
                  ? "/customers"
                  : tab.path;
            return erpIsItemVisible({ title: tab.label, url: accessPath, icon: LayoutDashboard });
          }),
        ],
        [
          ...erpPinnedItems,
          ...erpUtilityItems,
          ...ERP_CONTEXT_ITEMS.filter((item) => erpIsItemVisible(item)),
          ...ERP_ACCOUNTING_CONTEXT_ITEMS.filter((item) => erpIsItemVisible(item)),
        ]
      ).map((page) =>
        isRetailCompany && page.path === "/vouchers"
          ? { ...page, description: panelsText("panels.paymentAndReceiptVouchers") }
          : page
      ),
    [erpSections, erpPinnedItems, erpUtilityItems, erpIsItemVisible, isRetailCompany, canSeeAdminCommands]
  );

  const factoryPages = useMemo(() => {
    const accessibleExtras = [...FACTORY_EXTRAS_ALWAYS, ...FACTORY_CONTEXT_SEARCH, ...FACTORY_HUB_TABS].filter(
      (entry) => factoryIsPinnedVisible({ url: entry.path }) && factoryIsHubTabVisible(entry.path)
    );
    return buildEntries(factorySections, [
      ...accessibleExtras,
      ...(hasRolePermission(shellRole, "system.developer")
        ? [...FACTORY_ACCOUNTING_CONTEXT, ...FACTORY_MAINTENANCE_CONTEXT]
        : []),
    ]);
  }, [factorySections, factoryIsPinnedVisible, factoryIsHubTabVisible, shellRole]);

  const propertiesPages = useMemo(() => {
    const canDeveloper = canUsePropertiesCapability("developer", user, selectedCompany);
    const canAdmin = canUsePropertiesCapability("admin", user, selectedCompany);
    const candidateExtras = [
      ...PROPERTIES_EXTRAS,
      ...(canDeveloper
        ? [...PROPERTIES_DEVELOPER_EXTRAS, ...PROPERTIES_ACCOUNTING_CONTEXT, ...PROPERTIES_MAINTENANCE_CONTEXT]
        : []),
      ...(canAdmin ? PROPERTIES_ADMIN_EXTRAS : []),
    ];
    return buildEntries(
      getPropertiesVisibleNavSections(canDeveloper, canUsePropertiesCapability("inventory", user, selectedCompany)),
      candidateExtras.filter((entry) => canNavigateProperties(entry.path, user, selectedCompany))
    );
  }, [user, selectedCompany]);

  const { showErp, showFactory, showProperties, showAdmin } = visibleSections(
    isPOS,
    hasErpAccess,
    hasFactoryAccess,
    hasPropertiesAccess,
    canSeeAdminCommands
  );
  // Entries whose page lives only in ErpRoutes are dropped outside the ERP
  // shell: under a factory company the guard redirects the unprefixed path away,
  // so offering them means offering a command that goes somewhere else.
  const visibleAdminPages = useMemo(
    () =>
      appMode === "factory" ? factoryAdminPages : adminPages.filter((page) => !page.erpShellOnly || appMode === "erp"),
    [appMode]
  );
  const showIntercompany = !isPOS && (showErp || showFactory);

  const renderCommandSeparator = () => (showErp || showFactory) && showProperties && <CommandSeparator />;
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder={t("shell.searchPages")} data-testid="input-command-palette" />
      <CommandList className="max-h-[420px]">
        <CommandEmpty>{t("shell.noPagesFound")}</CommandEmpty>

        {isPOS && (
          <CommandGroup heading="POS">
            {(isRetailCompany ? retailPosPages : posPages).map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}

        {showErp && (
          <CommandGroup heading="ERP">
            {erpPages.map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}

        {showErp && showFactory && <CommandSeparator />}

        {showFactory && (
          <CommandGroup heading={mt("panels.factory")}>
            {factoryPages.map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}
        {renderCommandSeparator()}

        {showProperties && (
          <CommandGroup heading={mt("panels.properties")}>
            {propertiesPages.map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}

        {showAdmin && <CommandSeparator />}

        {showAdmin && (
          <CommandGroup heading={mt("panels.adminSettings")}>
            {visibleAdminPages.map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}

        {showIntercompany && <CommandSeparator />}
        {showIntercompany && (
          <CommandGroup heading={mt("panels.intercompany")}>
            {intercompanyPages.map((p) => (
              <PaletteItem key={p.path} page={p} onSelect={navigate} />
            ))}
          </CommandGroup>
        )}

        <CommandSeparator />
        <AskAssistantGroup setOpen={setOpen} />
      </CommandList>
    </CommandDialog>
  );
}

function AskAssistantGroup({ setOpen }: { setOpen: (value: boolean) => void }) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  return (
    <CommandGroup heading={mt("panels.aiAssistant")}>
      <CommandItem
        onSelect={() => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("openAIChat", { detail: { prefill: "" } }));
        }}
        data-testid="command-ask-ai"
      >
        <Sparkles className="me-2 h-4 w-4 text-primary" />
        <AskAiAssistantSection />
      </CommandItem>
    </CommandGroup>
  );
}

function AskAiAssistantSection() {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <div className="flex flex-col">
      <span>{t("shell.askAiAssistant")}</span>
      <span className="text-xs text-muted-foreground">{t("shell.openErpAiChatbot")}</span>
    </div>
  );
}

function usePaletteHotkey(
  open: boolean,
  setOpen: (value: boolean) => void,
  isAdminOwner: boolean,
  hotkeyEnabled: boolean
) {
  useEffect(() => {
    if (!isAdminOwner || !hotkeyEnabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, setOpen, isAdminOwner, hotkeyEnabled]);
}
