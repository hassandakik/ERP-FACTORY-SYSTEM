import { Suspense, useState, useRef } from "react";
import { PropertiesMobileBottomNav } from "@/components/PropertiesMobileBottomNav";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useMainContentFocus } from "@/hooks/use-main-content-focus";
import { PhoneSheetDialogs } from "@/components/ui/phone-sheet";
import { useDocumentAppShell } from "@/hooks/use-document-app-shell";
import { useVisualViewportMetrics } from "@/hooks/use-visual-viewport-metrics";
import { useScrollOverflowProbe } from "@/hooks/use-scroll-overflow-probe";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { SidebarProvider } from "@/components/ui/sidebar";
import { PropertiesSidebar } from "@/components/PropertiesSidebar";
import { AppTopBar } from "@/components/AppTopBar";
import { LazyOfflineBanner as OfflineBanner } from "@/components/LazyOfflineBanner";
import { RealtimeStatusIndicator } from "@/components/RealtimeStatusIndicator";
// Loaded on the first More tap, like the ERP phone page menu.
const PropertiesMobileNavSheet = lazy(() =>
  import("@/components/PropertiesMobileNavSheet").then((module) => ({ default: module.PropertiesMobileNavSheet }))
);
const CommandPalette = lazy(() =>
  import("@/components/CommandPalette").then((module) => ({ default: module.CommandPalette }))
);
import { SkipLink } from "@/components/ui/responsive-accessibility";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import { WorkspacePermissionRouteGate } from "@/components/CustomRouteGate";
import { canUseAdminSearch, type ShellUser } from "./shellUser";
import { MODULE_ACCENT } from "@/components/sidebar/sidebarPrimitives";
import "@/styles/properties-unified-theme.css";
import "@/styles/palette/shell.css";
import "@/styles/properties-unified-pages.css";
// Properties pages are the ERP pages: use the ERP design (Daybook, cards, tables) as is.
import "@/styles/erp-unified-theme.css";
// Same phone rules as the ERP (touch targets, controls, sticky voucher actions...).
import "@/styles/mobile/erp-mobile-operations.css";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

// Defer the route registry and its page preload metadata to the existing route boundary.
const PropertiesRoutes = lazy(() =>
  import("@/app/PropertiesRoutes").then((module) => ({ default: module.PropertiesRoutes }))
);

interface PropertiesShellProps {
  user: ShellUser;
  currentLocation: string;
  handleLogout: () => void;
  leaveConfirmDialog: React.ReactNode;
}

export function PropertiesShell({ user, currentLocation, handleLogout, leaveConfirmDialog }: PropertiesShellProps) {
  const { t: mt } = useModuleTranslation(shellCatalog);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileNavLoaded, setMobileNavLoaded] = useState(false);
  const routePath = currentLocation.split("?")[0] || "/";
  const { t } = useApplicationLanguage();
  const style = { "--sidebar-width": "16rem", "--sidebar-width-icon": "3rem" };
  const propertiesContainerRef = useRef<HTMLDivElement>(null);
  useMainContentFocus(currentLocation);
  // Lets shell-scoped CSS (the phone notes launcher rule) target Properties like ERP and Factory.
  useDocumentAppShell("properties");
  // Phone dialogs open as bottom sheets (PhoneSheetDialogs) sized to the visible viewport.
  useVisualViewportMetrics();
  // Fades the trailing edge of tab strips that still hide tabs (data-scroll-overflow).
  useScrollOverflowProbe(propertiesContainerRef);
  const hasAdminSearch = canUseAdminSearch(user);

  return (
    <PhoneSheetDialogs>
      <AppModeProvider mode="properties">
        <SkipLink>{t("accessibility.skipToMainContent")}</SkipLink>
        <SidebarProvider style={style as React.CSSProperties}>
          <div
            ref={propertiesContainerRef}
            data-properties-shell=""
            className="flex h-full min-h-0 w-full min-w-0 overflow-hidden"
          >
            <PropertiesSidebar user={user} onLogout={handleLogout} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <OfflineBanner />
              <RealtimeStatusIndicator />
              <AppTopBar
                accentColor={MODULE_ACCENT.properties}
                user={{ username: user.username, role: user.role ?? "" }}
                onLogout={handleLogout}
                onSearchOpen={() => setPaletteOpen(true)}
                simplifyMobileNavigation
              />
              <main
                id="main-content"
                tabIndex={-1}
                aria-label={mt("shell.propertiesWorkspace")}
                className="flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain outline-none"
              >
                <PropertiesRouteContent currentLocation={currentLocation} routePath={routePath} user={user} />
              </main>
              <PropertiesMobileBottomNav
                user={user}
                onMore={() => {
                  setMobileNavLoaded(true);
                  setMobileNavOpen(true);
                }}
                moreOpen={mobileNavOpen}
              />
              {mobileNavLoaded && (
                <Suspense fallback={null}>
                  <PropertiesMobileNavSheet user={user} open={mobileNavOpen} onOpenChange={setMobileNavOpen} />
                </Suspense>
              )}
            </div>
          </div>
        </SidebarProvider>
        {/* Search is optional; do not download its ERP/Factory navigation dependencies
            while a Properties route is trying to become interactive. */}
        <Suspense fallback={null}>
          {paletteOpen && (
            <CommandPalette
              open={paletteOpen}
              onOpenChange={setPaletteOpen}
              hasErpAccess={false}
              hasFactoryAccess={false}
              hasPropertiesAccess={true}
              isAdminOwner={hasAdminSearch}
              user={user}
            />
          )}
        </Suspense>
        {leaveConfirmDialog}
      </AppModeProvider>
    </PhoneSheetDialogs>
  );
}

function PropertiesRouteContent({
  currentLocation,
  routePath,
  user,
}: {
  currentLocation: string;
  routePath: string;
  user: ShellUser;
}) {
  const { t: mt } = useModuleTranslation(shellCatalog);
  return (
    <WorkspaceRouteBoundary
      resetKey={currentLocation}
      loadingTitle={mt("shell.loadingPropertiesWorkspace")}
      loadingDescription={mt("shell.preparingTheLatestProperty")}
    >
      {/* data-erp-route: the shared ERP phone rules key off this wrapper. */}
      <div data-workspace-route={routePath} data-erp-route={routePath} className="w-full min-w-0 max-w-full p-3 sm:p-6">
        <WorkspacePermissionRouteGate role={user.role}>
          <PropertiesRoutes user={user} />
        </WorkspacePermissionRouteGate>
      </div>
    </WorkspaceRouteBoundary>
  );
}
