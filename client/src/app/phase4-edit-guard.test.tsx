import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Form } from "@/components/ui/form";
import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useSectionSave } from "@/hooks/use-section-save";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { useVoucherEditGuard } from "@/pages/vouchers/useVoucherEditGuard";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { useAppNavigation } from "./useAppNavigation";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

type Surface = "shared-form" | "settings" | "purchase-order" | "voucher" | "pos" | "retail";

function SharedFormEditor() {
  const form = useForm<{ value: string }>({ defaultValues: { value: "saved" } });
  return (
    <Form {...form}>
      <input aria-label="shared-form" {...form.register("value")} />
    </Form>
  );
}

function SettingsEditor() {
  const section = useSectionSave({
    saved: { value: "saved" },
    save: async () => undefined,
    successTitle: "Settings saved",
  });
  return (
    <input
      aria-label="settings"
      value={section.draft.value}
      onChange={(event) => section.update({ value: event.target.value })}
    />
  );
}

function PurchaseOrderEditor() {
  const [value, setValue] = useState("saved");
  useDraftChanges(() => ({ value }), true);
  return <input aria-label="purchase-order" value={value} onChange={(event) => setValue(event.target.value)} />;
}

function VoucherEditor() {
  const bar = useVoucherEditGuard(false);
  return (
    <form>
      <input aria-label="voucher" defaultValue="saved" />
      <div ref={bar} />
    </form>
  );
}

function PosEditor() {
  const [value, setValue] = useState("saved");
  useUnsavedEdits(value !== "saved");
  return <input aria-label="pos" value={value} onChange={(event) => setValue(event.target.value)} />;
}

function RetailEditor() {
  const [value, setValue] = useState("saved");
  const [saving, setSaving] = useState(false);
  useUnsavedEdits(value !== "saved", saving);
  return (
    <>
      <input aria-label="retail" value={value} onChange={(event) => setValue(event.target.value)} />
      <button type="button" onClick={() => setSaving(true)}>Start save</button>
    </>
  );
}

function SurfaceEditor({ surface }: { surface: Surface }) {
  switch (surface) {
    case "shared-form":
      return <SharedFormEditor />;
    case "settings":
      return <SettingsEditor />;
    case "purchase-order":
      return <PurchaseOrderEditor />;
    case "voucher":
      return <VoucherEditor />;
    case "pos":
      return <PosEditor />;
    case "retail":
      return <RetailEditor />;
  }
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
      if (surface === "voucher") fireEvent.pointerDown(field);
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
