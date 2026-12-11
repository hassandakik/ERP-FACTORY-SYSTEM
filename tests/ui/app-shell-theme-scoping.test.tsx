/**
 * The Factory, Properties and ERP shells each scope their unified theme to
 * themselves: while mounted, a shell marks `<html data-app-shell="<mode>">`
 * (the selector every theme stylesheet keys off). The Factory shell also wires
 * the phone layout: its dialogs open as bottom sheets sized from the
 * visual-viewport metrics it publishes, inside a scrolling workspace landmark
 * with phone touch targets.
 *
 * The real shells are mounted through the page harness (real providers, wouter
 * memory router, fake network) on a phone-width window. The probe dialog is
 * passed through the shells' own `leaveConfirmDialog` slot, which every shell
 * renders inside its PhoneSheetDialogs provider, exactly where AuthenticatedApp
 * puts its unsaved-changes dialog.
 *
 * Replaces the TSX source-text checks formerly in
 * client/src/styles/factory-unified-theme-rendering.test.ts:
 *   - shell contains `useDocumentAppShell("<mode>")`  -> "marks the document ..."
 *   - FactoryShell contains `useVisualViewportMetrics()` and `<PhoneSheetDialogs>`
 *                                                     -> "opens Factory dialogs as phone sheets ..."
 *   - FactoryShell contains the max-sm touch-target classes, `data-factory-workspace="true"`
 *     and `overflow-y-auto`                           -> "renders the Factory workspace landmark ..."
 * Which theme stylesheet each shell imports is not observable here: the frontend
 * Vitest config does not process CSS, so an import leaves no trace in the DOM.
 * The stylesheet-content checks stay in that file.
 */
import React from "react";
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FactoryShell } from "@/app/FactoryShell";
import { PropertiesShell } from "@/app/PropertiesShell";
import { ErpShell } from "@/app/ErpShell";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { renderPage } from "./pageHarness";

type Mode = "factory" | "properties" | "erp";
const MODES: Mode[] = ["factory", "properties", "erp"];
const user = { id: "u1", username: "rania", role: "Admin" };
const ROUTES: Record<Mode, string> = {
  factory: "/factory/shell-probe",
  properties: "/properties/shell-probe",
  erp: "/shell-probe",
};

// Stands in for AuthenticatedApp's leave-confirmation dialog, to observe how a shell frames dialogs.
const probeDialog = (
  <Dialog open>
    <DialogContent>
      <DialogTitle>Record withdrawal</DialogTitle>
      <DialogDescription>Phone sheet probe</DialogDescription>
    </DialogContent>
  </Dialog>
);

function shell(mode: Mode, leaveConfirmDialog: React.ReactNode = null): React.ReactElement {
  if (mode === "factory") {
    return (
      <FactoryShell
        key="factory"
        user={user}
        myAccess={undefined}
        factoryDefaultPage="/factory"
        handleLogout={vi.fn()}
        leaveConfirmDialog={leaveConfirmDialog}
      />
    );
  }
  if (mode === "properties") {
    return (
      <PropertiesShell
        key="properties"
        user={user}
        currentLocation={ROUTES.properties}
        handleLogout={vi.fn()}
        leaveConfirmDialog={leaveConfirmDialog}
      />
    );
  }
  return <ErpShell key="erp" user={user} hasErpAccess handleLogout={vi.fn()} leaveConfirmDialog={leaveConfirmDialog} />;
}

// App.tsx mounts every shell under the ThemeProvider (the top bar's theme toggle reads it).
const mount = (ui: React.ReactElement, mode: Mode) => {
  const view = renderPage(<ThemeProvider>{ui}</ThemeProvider>, {
    route: ROUTES[mode],
    appMode: mode === "factory" ? "factory" : "erp",
  });
  return { ...view, rerender: (next: React.ReactElement) => view.rerender(<ThemeProvider>{next}</ThemeProvider>) };
};

class FakeVisualViewport extends EventTarget {
  height = 640;
  offsetTop = 0;
}

const root = document.documentElement;
const originalWidth = window.innerWidth;
const originalHeight = window.innerHeight;

beforeEach(() => {
  Object.defineProperty(window, "visualViewport", { configurable: true, value: new FakeVisualViewport() });
  // A portrait phone: jsdom has no matchMedia, so the phone layout follows innerWidth.
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
});

afterEach(() => {
  Reflect.deleteProperty(window, "visualViewport");
  Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: originalHeight });
  delete root.dataset.appShell;
});

describe("unified themes stay scoped to the shell that owns them", () => {
  it.each(MODES)("marks the document with its app shell while mounted: %s", async (mode) => {
    const view = mount(shell(mode), mode);
    expect(root).toHaveAttribute("data-app-shell", mode);
    view.unmount();
    expect(root).not.toHaveAttribute("data-app-shell");
  });

  it("hands the document marker to whichever shell mounts next", async () => {
    const view = mount(<>{shell("factory")}</>, "factory");
    expect(root).toHaveAttribute("data-app-shell", "factory");
    view.rerender(
      <>
        {shell("factory")}
        {shell("erp")}
      </>
    );
    expect(root).toHaveAttribute("data-app-shell", "erp");
    // The Factory shell leaving does not strip the ERP shell's marker.
    view.rerender(<>{shell("erp")}</>);
    expect(root).toHaveAttribute("data-app-shell", "erp");
    view.unmount();
    expect(root).not.toHaveAttribute("data-app-shell");
  });
});

describe("Factory phone layout and dialogs stay attached to the Factory shell", () => {
  it("renders the Factory workspace landmark as a scroll region with phone touch targets", async () => {
    mount(shell("factory"), "factory");
    const main = screen.getByRole("main", { name: "Factory and inventory workspace" });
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
    const view = mount(shell("factory", probeDialog), "factory");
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
