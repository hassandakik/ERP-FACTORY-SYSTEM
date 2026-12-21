import { Suspense, useEffect, useState, useRef } from "react";
import { useLocation } from "wouter";
import { useMainContentFocus } from "@/hooks/use-main-content-focus";
import { useScrollOverflowProbe } from "@/hooks/use-scroll-overflow-probe";
import { useButtonClickFeedback } from "@/hooks/use-button-click-feedback";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DailyRateModal } from "@/components/DailyRateModal";
import { FactorySidebar } from "@/components/FactorySidebar";
import { FactoryMobileNav } from "@/components/FactoryMobileNav";
import { FactoryRoutes } from "@/components/FactoryRoutes";
import { FactoryCatalogLanguageSwitch } from "@/components/FactoryCatalogLanguageSwitch";
import { FactoryMhdViewToggle } from "@/components/FactoryMhdViewToggle";
import { AppTopBar } from "@/components/AppTopBar";
import { LazyOfflineBanner as OfflineBanner } from "@/components/LazyOfflineBanner";
import { RealtimeStatusIndicator } from "@/components/RealtimeStatusIndicator";
import { MODULE_ACCENT } from "@/components/sidebar/sidebarPrimitives";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SkipLink } from "@/components/ui/responsive-accessibility";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import type { MyAccess } from "./factoryAccessGuard";
import { canUseAdminSearch, type ShellUser } from "./shellUser";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { PhoneSheetDialogs } from "@/components/ui/phone-sheet";
import { useDocumentAppShell } from "@/hooks/use-document-app-shell";
import { useVisualViewportMetrics } from "@/hooks/use-visual-viewport-metrics";
import { WorkspacePermissionRouteGate } from "@/components/CustomRouteGate";
import "@/styles/mobile/factory-mobile-operations.css";
import "@/styles/factory-unified-theme.css";

const CommandPalette = lazy(() =>
  import("@/components/CommandPalette").then((module) => ({ default: module.CommandPalette }))
);

const FactoryFrenchCatalogManager = lazy(() =>
  import("@/components/FactoryFrenchCatalogManager").then((module) => ({
    default: module.FactoryFrenchCatalogManager,
  }))
);
const FactoryBilingualDocumentActions = lazy(() =>
  import("@/components/FactoryBilingualDocumentActions").then((module) => ({
    default: module.FactoryBilingualDocumentActions,
  }))
);
const HistoricalReplaySafetyPanel = lazy(() =>
  import("@/components/HistoricalReplaySafetyPanel").then((module) => ({
    default: module.HistoricalReplaySafetyPanel,
  }))
);
const HistoricalReplayNetEffectPanel = lazy(() =>
  import("@/components/HistoricalReplayNetEffectPanel").then((module) => ({
    default: module.HistoricalReplayNetEffectPanel,
  }))
);

interface FactoryShellProps {
  user: ShellUser;
  myAccess: MyAccess | undefined;
  factoryDefaultPage: string;
  handleLogout: () => void;
  leaveConfirmDialog: React.ReactNode;
}

const factoryWorkspaceClasses = [
  "[&_button]:touch-manipulation",
  "max-sm:[&_button]:min-h-11",
  "max-sm:[&_input]:min-h-11",
  "max-sm:[&_input]:text-base",
  "max-sm:[&_select]:min-h-11",
  "max-sm:[&_textarea]:min-h-24",
  "[&_form]:min-w-0",
  "[&_form]:max-w-full",
  "[&_fieldset]:min-w-0",
  "[&_img]:max-w-full",
  "**:[[role=tablist]]:max-w-full",
  "**:[[role=listbox]]:max-h-[min(24rem,70dvh)]",
  "**:data-mobile-data-list:max-w-full",
  "**:data-table-scroll-region:max-w-full",
].join(" ");

function factoryDocumentRoutes(currentLocation: string) {
  const isRawStockRecalculateRoute =
    currentLocation === "/factory/raw-stock/recalculate" ||
    currentLocation.startsWith("/factory/raw-stock/recalculate?");
  const isBilingualDocumentRoute =
    /^\/factory\/sales\/pending-invoices\/\d+\/verify(?:\?|$)/.test(currentLocation) ||
    /^\/factory\/invoices\/\d+\/loading-scan(?:\?|$)/.test(currentLocation);
  return { isRawStockRecalculateRoute, isBilingualDocumentRoute };
}

export function FactoryShell({
  user,
  myAccess,
  factoryDefaultPage,
  handleLogout,
  leaveConfirmDialog,
}: FactoryShellProps) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteLoaded, setPaletteLoaded] = useState(false);
  const [currentLocation] = useLocation();
  const { selectedCompany } = useCompany();
  const { language, t } = useApplicationLanguage();
  const factoryContainerRef = useRef<HTMLDivElement>(null);
  useButtonClickFeedback(factoryContainerRef);

  const style = { "--sidebar-width": "16rem", "--sidebar-width-icon": "3rem" };
  const { isRawStockRecalculateRoute, isBilingualDocumentRoute } = factoryDocumentRoutes(currentLocation);
  useMainContentFocus(currentLocation);
  // Fades the trailing edge of tab strips that still hide tabs (data-scroll-overflow).
  useScrollOverflowProbe(factoryContainerRef);
  // Phone dialogs open as bottom sheets (PhoneSheetDialogs) sized to the visible viewport, so the
  // on-screen keyboard never hides their actions.
  useDocumentAppShell("factory");
  useVisualViewportMetrics();
  const hasAdminSearch = canUseAdminSearch(user);

  // The command palette is optional. Load its route catalogue only after the
  // operator asks for it, while preserving Ctrl+/ and Cmd+/ from first paint.
  useEffect(() => {
    if (!hasAdminSearch) return;
    const openFromShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "/") return;
      event.preventDefault();
      setPaletteLoaded(true);
      setPaletteOpen((open) => !open);
    };
    window.addEventListener("keydown", openFromShortcut);
    return () => window.removeEventListener("keydown", openFromShortcut);
  }, [hasAdminSearch]);

  const openPalette = () => {
    setPaletteLoaded(true);
    setPaletteOpen(true);
  };

  return (
    <PhoneSheetDialogs>
      <AppModeProvider mode="factory">
        <SkipLink>{t("accessibility.skipToMainContent")}</SkipLink>
        <SidebarProvider style={style as React.CSSProperties}>
          <div ref={factoryContainerRef} className="flex h-full min-h-0 w-full min-w-0 overflow-hidden">
            {selectedCompany?.id && <DailyRateModal companyId={selectedCompany.id} />}
            <FactorySidebar user={user} onLogout={handleLogout} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <OfflineBanner />
              <RealtimeStatusIndicator />
              <AppTopBar
                accentColor={MODULE_ACCENT.factory}
                user={{ username: user.username, role: user.role ?? "" }}
                onLogout={handleLogout}
                onSearchOpen={openPalette}
              />
              <main
                id="main-content"
                tabIndex={-1}
                aria-label="Factory and inventory workspace"
                data-factory-workspace="true"
                className={`flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain outline-none ${factoryWorkspaceClasses}`}
              >
                <WorkspaceRouteBoundary
                  resetKey={currentLocation}
                  loadingTitle="Loading factory workspace"
                  loadingDescription="Preparing the latest factory and inventory information."
                  className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6"
                >
                  <FactoryCatalogLanguageSwitch />
                  <FactoryMhdViewToggle />
                  <Suspense fallback={null}>
                    {language === "fr" ? <FactoryFrenchCatalogManager /> : null}
                    {isBilingualDocumentRoute ? <FactoryBilingualDocumentActions /> : null}
                    <ErrorBoundary resetKey={`${currentLocation}:historical-replay-preview`}>
                      {isRawStockRecalculateRoute ? (
                        <>
                          <HistoricalReplaySafetyPanel />
                          <HistoricalReplayNetEffectPanel />
                        </>
                      ) : null}
                    </ErrorBoundary>
                  </Suspense>
                  <WorkspacePermissionRouteGate role={user.role}>
                    <FactoryRoutes user={user} myAccess={myAccess} factoryDefaultPage={factoryDefaultPage} />
                  </WorkspacePermissionRouteGate>
                </WorkspaceRouteBoundary>
              </main>
              <FactoryMobileNav user={user} />
            </div>
          </div>
        </SidebarProvider>
        {paletteLoaded && (
          <Suspense fallback={null}>
            <CommandPalette
              open={paletteOpen}
              onOpenChange={setPaletteOpen}
              hasErpAccess={false}
              hasFactoryAccess={true}
              isAdminOwner={hasAdminSearch}
              hotkeyEnabled={false}
              user={user}
            />
          </Suspense>
        )}
        {leaveConfirmDialog}
      </AppModeProvider>
    </PhoneSheetDialogs>
  );
}
