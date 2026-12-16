import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { Activity, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Form } from "@/components/ui/form";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { useVoucherEditGuard } from "@/pages/vouchers/useVoucherEditGuard";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { useAppNavigation } from "./useAppNavigation";

function escape(options = {}) {
  fireEvent.keyDown(document.activeElement ?? document, { key: "Escape", ...options });
}

function Editor({
  dirty = false,
  layer = false,
  children,
}: {
  dirty?: boolean;
  layer?: boolean;
  children?: ReactNode;
}) {
  const { showLeaveConfirm, setShowLeaveConfirm, handleConfirmLeave } = useAppNavigation();
  const [panel, setPanel] = useState(layer);
  useEscapeBack(panel ? () => setPanel(false) : null, { priority: "layer" });
  useUnsavedEdits(dirty);
  const form = useForm({ defaultValues: { name: "Original" } });
  return (
    <main id="main-content">
      {children}
      {panel && <span>Inline panel</span>}
      <Form {...form}>
        <form>
          <input aria-label="Name" {...form.register("name")} />
        </form>
      </Form>
      <input type="search" aria-label="Search" />
      <button data-testid="button-back">Back</button>
      <Dialog.Root>
        <Dialog.Trigger>Open editor</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Content>
            <Dialog.Title>Popup</Dialog.Title>
            <Dialog.Description>Options</Dialog.Description>
            <Popover.Root>
              <Popover.Trigger>Open options</Popover.Trigger>
              <Popover.Portal>
                <Popover.Content>Nested options</Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <AppLeaveConfirmDialog
        open={showLeaveConfirm}
        onOpenChange={setShowLeaveConfirm}
        onConfirm={handleConfirmLeave}
      />
    </main>
  );
}

let uninstall: () => void;
let back: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  history.replaceState({}, "", "/stock");
  uninstall = installErpNavigationHistory("1:7");
  history.pushState({}, "", "/edit");
  back = vi.spyOn(history, "back").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  uninstall();
  delete window.__escBackConfirm;
  vi.restoreAllMocks();
});

describe("one Escape, one action", () => {
  it("closes a nested popover, dialog and inline panel before asking about edits", async () => {
    render(<Editor dirty layer />);
    fireEvent.click(screen.getByText("Open editor"));
    fireEvent.click(await screen.findByText("Open options"));
    await screen.findByText("Nested options");
    escape();
    await waitFor(() => expect(screen.queryByText("Nested options")).toBeNull());
    expect(screen.getByText("Popup")).toBeTruthy();
    escape({ repeat: true });
    expect(screen.getByText("Popup")).toBeTruthy();
    escape();
    await waitFor(() => expect(screen.queryByText("Popup")).toBeNull());
    expect(screen.getByText("Inline panel")).toBeTruthy();
    escape();
    expect(screen.queryByText("Inline panel")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    escape();
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(back).not.toHaveBeenCalled();
  });

  it("keeps edits on Escape or Cancel and discards only on explicit confirmation", async () => {
    window.__escBackConfirm = vi.fn();
    render(<Editor />);
    const field = screen.getByLabelText("Name");
    fireEvent.change(field, { target: { value: "Updated" } });
    escape();
    await screen.findByRole("alertdialog");
    escape();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByDisplayValue("Updated")).toBe(field);
    escape();
    fireEvent.click(await screen.findByText("Keep editing"));
    expect(screen.getByDisplayValue("Updated")).toBe(field);
    expect(back).not.toHaveBeenCalled();
    expect(window.__escBackConfirm).not.toHaveBeenCalled();
    escape();
    fireEvent.click(await screen.findByText("Discard changes"));
    expect(window.__escBackConfirm).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("does not treat reverted values, searches or invisible layers as edits", () => {
    render(
      <>
        <Editor />
        <div hidden>
          <div role="dialog" data-state="open" />
        </div>
        <div style={{ display: "none" }} role="menu" />
        <div role="listbox" aria-hidden="true" />
        <div role="dialog" data-state="closed" />
      </>
    );
    const field = screen.getByLabelText("Name");
    fireEvent.change(field, { target: { value: "Draft" } });
    fireEvent.change(field, { target: { value: "Original" } });
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "ABC" } });
    escape({ isComposing: true });
    escape({ ctrlKey: true });
    escape({ repeat: true });
    expect(back).not.toHaveBeenCalled();
    escape();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("does not discard from a stale confirmation after navigation", async () => {
    window.__escBackConfirm = vi.fn();
    render(<Editor dirty />);
    fireEvent.click(screen.getByTestId("button-back"));
    await screen.findByRole("alertdialog");
    act(() => history.pushState({}, "", "/other"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(back).not.toHaveBeenCalled();
    expect(window.__escBackConfirm).not.toHaveBeenCalled();
  });

  it("never offers to discard on the first visit", () => {
    uninstall();
    uninstall = installErpNavigationHistory("1:8");
    render(<Editor dirty />);
    escape();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(back).not.toHaveBeenCalled();
  });

  it("honors multiple draft owners and releases hidden pages", async () => {
    function Section() {
      useUnsavedEdits(true);
      return null;
    }
    const { rerender } = render(
      <Editor dirty>
        <Activity mode="visible">
          <Section />
        </Activity>
      </Editor>
    );
    rerender(
      <Editor>
        <Activity mode="visible">
          <Section />
        </Activity>
      </Editor>
    );
    escape();
    fireEvent.click(await screen.findByText("Keep editing"));
    rerender(
      <Editor>
        <Activity mode="hidden">
          <Section />
        </Activity>
      </Editor>
    );
    escape();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("gives an expanded combobox one Escape before route navigation", () => {
    function Picker() {
      const [open, setOpen] = useState(true);
      return (
        <input
          aria-label="Lookup"
          role="combobox"
          aria-expanded={open}
          aria-controls="results"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
        />
      );
    }
    render(
      <Editor>
        <Picker />
      </Editor>
    );
    screen.getByLabelText("Lookup").focus();
    escape();
    expect(screen.getByLabelText("Lookup").getAttribute("aria-expanded")).toBe("false");
    expect(back).not.toHaveBeenCalled();
    escape();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("guards model changes outside a form and clears them when reverted", async () => {
    function Draft() {
      const [amount, setAmount] = useState(500);
      useDraftChanges(() => ({ amount }));
      return <button onClick={() => setAmount(amount === 500 ? 700 : 500)}>{amount}</button>;
    }
    render(
      <Editor>
        <Draft />
      </Editor>
    );
    fireEvent.click(screen.getByText("500"));
    escape();
    fireEvent.click(await screen.findByText("Keep editing"));
    fireEvent.click(screen.getByText("700"));
    escape();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("guards a voucher field even when the page has no React Hook Form", async () => {
    function Voucher() {
      const bar = useVoucherEditGuard(false);
      return (
        <form>
          <input aria-label="Amount" defaultValue="500" />
          <div ref={bar} />
        </form>
      );
    }
    render(
      <>
        <Editor />
        <Voucher />
      </>
    );
    const input = screen.getByLabelText("Amount");
    fireEvent.focusIn(input);
    fireEvent.change(input, { target: { value: "700" } });
    escape();
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(back).not.toHaveBeenCalled();
  });
});
