/**
 * The Factory, Properties and ERP shells each scope their unified theme to
 * themselves: while mounted, a shell marks `<html data-app-shell="<mode>">`
 * (the selector every theme stylesheet keys off) and only that shell's theme
 * stylesheet is loaded with it. The Factory shell also wires the phone layout:
 * its dialogs open as bottom sheets sized from the visual-viewport metrics it
 * publishes, inside a scrolling workspace landmark with phone touch targets.
 *
 * Replaces the TSX source-text checks formerly in
 * client/src/styles/factory-unified-theme-rendering.test.ts:
 *   - shell contains `useDocumentAppShell("<mode>")`  -> "marks the document ..."
 *   - shell imports `styles/<mode>-unified-theme.css` and not the other modes'
 *                                                     -> "loads only its own theme stylesheet"
 *   - FactoryShell contains `useVisualViewportMetrics()` and `<PhoneSheetDialogs>`
 *                                                     -> "opens Factory dialogs as phone sheets ..."
 *   - FactoryShell contains the max-sm touch-target classes, `data-factory-workspace="true"`
 *     and `overflow-y-auto`                           -> "renders the Factory workspace landmark ..."
 * The stylesheet-content checks stay in that file.
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { stub, loadedThemes } = vi.hoisted(() => ({
  stub: (testId: string) =>
    function Stub() {
      return <div data-testid={testId} />;
    },
  loadedThemes: [] as string[],
}));

vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/workspace", vi.fn()],
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (key: string) => key }),
  useOptionalApplicationLanguage: () => null,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 4, name: "Golden Coast", companyType: "factory" } }),
  useOptionalCompany: () => null,
}));
vi.mock("@/hooks/useChristmasMode", () => ({
  useChristmasMode: () => ({ settingQuery: { data: undefined }, updatePersonalPreference: { isPending: false } }),
}));
vi.mock("@/hooks/use-erp-phone-layout", () => ({ useErpPhoneLayout: () => true }));
vi.mock("@/components/AppTopBar", () => ({ AppTopBar: () => <header /> }));
vi.mock("@/components/AppSidebar", () => ({ AppSidebar: stub("sidebar") }));
vi.mock("@/components/FactorySidebar", () => ({ FactorySidebar: stub("sidebar") }));
vi.mock("@/components/PropertiesSidebar", () => ({ PropertiesSidebar: stub("sidebar") }));
vi.mock("@/components/DailyRateModal", () => ({ DailyRateModal: () => null, CompanyDailyRateModal: () => null }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/CommandPalette", () => ({ CommandPalette: () => null }));
vi.mock("@/components/ErpMobileBottomNav", () => ({ ErpMobileBottomNav: () => null }));
vi.mock("@/app/ErpAccessBoundary", () => ({
  ErpAccessBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/routes/AppRoutes", () => ({ Router: stub("routes") }));
vi.mock("@/app/PropertiesRoutes", () => ({ PropertiesRoutes: stub("routes") }));
vi.mock("@/components/FactoryCatalogLanguageSwitch", () => ({ FactoryCatalogLanguageSwitch: () => null }));
vi.mock("@/components/FactoryMhdViewToggle", () => ({ FactoryMhdViewToggle: () => null }));
// Record which theme stylesheet a shell module pulls in when it is evaluated.
vi.mock("@/styles/factory-unified-theme.css", () => {
  loadedThemes.push("factory");
  return {};
});
vi.mock("@/styles/properties-unified-theme.css", () => {
  loadedThemes.push("properties");
  return {};
});
vi.mock("@/styles/erp-unified-theme.css", () => {
  loadedThemes.push("erp");
  return {};
});

type Mode = "factory" | "properties" | "erp";
const MODES: Mode[] = ["factory", "properties", "erp"];
const user = { id: "u1", username: "rania", role: "Admin" };

// Factory routes are replaced by one open dialog, to observe how the shell frames dialogs. Mocked
// per load (not hoisted) so the probe and the shell share the same fresh module graph.
const factoryRoutesProbe = async () => {
  const { Dialog, DialogContent, DialogDescription, DialogTitle } = await import("@/components/ui/dialog");
  return {
    FactoryRoutes: () => (
      <Dialog open>
        <DialogContent>
          <DialogTitle>Record withdrawal</DialogTitle>
          <DialogDescription>Phone sheet probe</DialogDescription>
        </DialogContent>
      </Dialog>
    ),
  };
};

async function loadShell(mode: Mode): Promise<React.ReactElement> {
  if (mode === "factory") {
    vi.doMock("@/components/FactoryRoutes", factoryRoutesProbe);
    const { FactoryShell } = await import("@/app/FactoryShell");
    return (
      <FactoryShell
        user={user}
        myAccess={undefined}
        factoryDefaultPage="/factory"
        handleLogout={vi.fn()}
        leaveConfirmDialog={null}
      />
    );
  }
  if (mode === "properties") {
    const { PropertiesShell } = await import("@/app/PropertiesShell");
    return (
      <PropertiesShell user={user} currentLocation="/properties" handleLogout={vi.fn()} leaveConfirmDialog={null} />
    );
  }
  const { ErpShell } = await import("@/app/ErpShell");
  return <ErpShell user={user} hasErpAccess handleLogout={vi.fn()} leaveConfirmDialog={null} />;
}

function mount(shell: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => {}) } },
  });
  return render(<QueryClientProvider client={client}>{shell}</QueryClientProvider>);
}

class FakeVisualViewport extends EventTarget {
  height = 640;
  offsetTop = 0;
}

const root = document.documentElement;

beforeEach(() => {
  // A fresh module graph per test, so each shell's own imports are what get evaluated.
  vi.resetModules();
  loadedThemes.length = 0;
  Object.defineProperty(window, "visualViewport", { configurable: true, value: new FakeVisualViewport() });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "visualViewport");
  delete root.dataset.appShell;
});

describe("unified themes stay scoped to the shell that owns them", () => {
  it.each(MODES)("loads only its own theme stylesheet: %s", async (mode) => {
    await loadShell(mode);
    expect(loadedThemes).toEqual([mode]);
  });

  it.each(MODES)("marks the document with its app shell while mounted: %s", async (mode) => {
    const view = mount(await loadShell(mode));
    expect(root).toHaveAttribute("data-app-shell", mode);
    view.unmount();
    expect(root).not.toHaveAttribute("data-app-shell");
  });

  it("hands the document marker to whichever shell mounts next", async () => {
    const factory = mount(await loadShell("factory"));
    const erp = mount(await loadShell("erp"));
    expect(root).toHaveAttribute("data-app-shell", "erp");
    // The Factory shell leaving does not strip the ERP shell's marker.
    factory.unmount();
    expect(root).toHaveAttribute("data-app-shell", "erp");
    erp.unmount();
    expect(root).not.toHaveAttribute("data-app-shell");
  });
});

describe("Factory phone layout and dialogs stay attached to the Factory shell", () => {
  it("renders the Factory workspace landmark as a scroll region with phone touch targets", async () => {
    mount(await loadShell("factory"));
    // The probe dialog is modal, so the landmark is aria-hidden behind it.
    const main = screen.getByRole("main", { name: "Factory and inventory workspace", hidden: true });
    expect(main).toHaveAttribute("data-factory-workspace", "true");
    expect(main).toHaveClass(
      "overflow-y-auto",
      "max-sm:[&_button]:min-h-11",
      "max-sm:[&_input]:min-h-11",
      "max-sm:[&_select]:min-h-11",
      "max-sm:[&_textarea]:min-h-24"
    );
    expect(root).toHaveAttribute("data-app-shell", "factory");
  });

  it("opens Factory dialogs as phone sheets sized to the published visual viewport", async () => {
    const view = mount(await loadShell("factory"));
    const dialog = await screen.findByRole("dialog", { name: "Record withdrawal" });
    // PhoneSheetDialogs reaches the portalled dialog through context.
    expect(dialog).toHaveAttribute("data-phone-sheet", "true");
    expect(dialog).toHaveClass("bottom-[var(--erp-keyboard-inset,0px)]");
    // useVisualViewportMetrics publishes the visible height and keyboard inset the sheet uses.
    expect(root.style.getPropertyValue("--erp-visual-viewport-height")).toBe("640px");
    expect(root.style.getPropertyValue("--erp-keyboard-inset")).toBe("160px");
    view.unmount();
    expect(root.style.getPropertyValue("--erp-visual-viewport-height")).toBe("");
    expect(root.style.getPropertyValue("--erp-keyboard-inset")).toBe("");
  });
});
