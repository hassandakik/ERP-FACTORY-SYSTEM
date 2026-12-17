import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { useAppNavigation } from "./useAppNavigation";

type Surface = "shared-form" | "settings" | "purchase-order" | "voucher" | "pos" | "retail";

function SurfaceEditor({ surface }: { surface: Surface }) {
  const [value, setValue] = useState("saved");
  const modelBased = surface === "purchase-order";
  // These are the same shared registrations used by the settings, voucher,
  // POS and Retail editors; purchase-order models use the first-interaction
  // baseline because their initial data may arrive asynchronously.
  useUnsavedEdits(!modelBased && value !== "saved");
  useDraftChanges(() => ({ value }), modelBased);
  return (
    <label>
      {surface}
      <input aria-label={surface} value={value} onChange={(event) => setValue(event.target.value)} />
    </label>
  );
}

function Harness({ surface }: { surface: Surface }) {
  const { showLeaveConfirm, setShowLeaveConfirm, handleConfirmLeave } = useAppNavigation();
  return (
    <main id="main-content">
      <SurfaceEditor surface={surface} />
      <AppLeaveConfirmDialog
        open={showLeaveConfirm}
        onOpenChange={setShowLeaveConfirm}
        onConfirm={handleConfirmLeave}
      />
    </main>
  );
}

let uninstall: (() => void) | null = null;
beforeEach(() => {
  history.replaceState({}, "", "/stock");
  uninstall = installErpNavigationHistory("phase4-user:company");
  history.pushState({}, "", "/editor");
});
afterEach(() => {
  cleanup();
  uninstall?.();
  uninstall = null;
});

describe("Phase 4 edit guards", () => {
  it.each(["shared-form", "settings", "purchase-order", "voucher", "pos", "retail"] as const)(
    "prompts before leaving a changed %s editor and keeps the draft on cancel",
    async (surface) => {
      render(<Harness surface={surface} />);
      const field = screen.getByLabelText(surface);
      fireEvent.change(field, { target: { value: "draft" } });
      fireEvent.keyDown(field, { key: "Escape", code: "Escape" });

      expect(await screen.findByRole("alertdialog")).toBeTruthy();
      fireEvent.click(screen.getByText("Keep editing"));
      expect(screen.getByDisplayValue("draft")).toBe(field);
    }
  );

  it("treats an in-flight save as protected until the save finishes", async () => {
    function SavingEditor() {
      useUnsavedEdits(false, true);
      return null;
    }
    function Page() {
      const { showLeaveConfirm, setShowLeaveConfirm, handleConfirmLeave } = useAppNavigation();
      return (
        <main id="main-content">
          <SavingEditor />
          <AppLeaveConfirmDialog
            open={showLeaveConfirm}
            onOpenChange={setShowLeaveConfirm}
            onConfirm={handleConfirmLeave}
          />
        </main>
      );
    }
    render(<Page />);
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
  });

  it("fails closed when an editor's dirty checker throws", async () => {
    function BrokenEditor() {
      const { showLeaveConfirm, setShowLeaveConfirm, handleConfirmLeave } = useAppNavigation();
      useUnsavedEdits(() => {
        throw new Error("editor state unavailable");
      });
      return (
        <main id="main-content">
          <AppLeaveConfirmDialog
            open={showLeaveConfirm}
            onOpenChange={setShowLeaveConfirm}
            onConfirm={handleConfirmLeave}
          />
        </main>
      );
    }
    render(<BrokenEditor />);
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
  });
});
