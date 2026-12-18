import { installIosWorkspaceBack } from "@/lib/ios-workspace-back";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageHeader } from "@/components/PageHeader";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { getWorkspaceHistoryEntryKey, installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { VisitContext } from "@/lib/workspace-visit";
import { handleBackButton } from "@/lib/nativeBackButton";
import { AppLeaveConfirmDialog } from "./AppLeaveConfirmDialog";
import { useAppNavigation } from "./useAppNavigation";

const origin = "/stock?group=EG#row-350";
const editor = "/properties/units?tab=cost#edit";
let uninstall: () => void;
let removeSwipe: () => void;

function swipe(x = 10, dx = 120, dy = 0) {
  const touch = { identifier: 1, clientX: x, clientY: 200 };
  fireEvent.touchStart(document, { touches: [touch] });
  fireEvent.touchEnd(document, { touches: [], changedTouches: [{ ...touch, clientX: x + dx, clientY: 200 + dy }] });
}
const exitApp = vi.fn(() => Promise.resolve());
const rawBack = vi.fn();

function android() {
  handleBackButton(
    { canGoBack: true },
    {
      app: { exitApp, addListener: async () => ({ remove: () => undefined }) },
      doc: document,
      location,
      history: { back: rawBack },
    }
  );
}

function Surface({ dirty = false, panel = false }: { dirty?: boolean; panel?: boolean }) {
  const [open, setOpen] = useState(panel);
  const nav = useAppNavigation();
  const parent = useBackToParent("/other");
  useUnsavedEdits(dirty);
  useEscapeBack(open ? () => setOpen(false) : null, { priority: "layer" });
  return (
    <main id="main-content">
      <VisitContext.Provider value={getWorkspaceHistoryEntryKey()}>
        <PageHeader title="Unit" onBack={rawBack} backButtonTestId="custom-return" />
      </VisitContext.Provider>
      {open && <span>Details</span>}
      <input aria-label="Note" defaultValue="unsaved" />
      <button onClick={parent}>Parent</button>
      <button onClick={nav.handleGoBack}>POS</button>
      <AppLeaveConfirmDialog
        open={nav.showLeaveConfirm}
        onOpenChange={nav.setShowLeaveConfirm}
        onConfirm={nav.handleConfirmLeave}
      />
    </main>
  );
}

beforeEach(() => {
  removeSwipe = installIosWorkspaceBack(document);
  history.replaceState({}, "", origin);
  uninstall = installErpNavigationHistory("owner:7");
  history.pushState({}, "", editor);
});
afterEach(() => {
  removeSwipe();
  cleanup();
  uninstall();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("universal workspace Back", () => {
  it("guards native Back before a dirty editor can unmount and allows Forward", async () => {
    uninstall();
    const navigation = Object.assign(new EventTarget(), { currentEntry: { index: 1 } });
    vi.stubGlobal("navigation", navigation);
    try {
      history.replaceState({}, "", origin);
      uninstall = installErpNavigationHistory("owner:7");
      history.pushState({}, "", editor);
      render(<Surface dirty />);
      const move = (index: number, sameDocument = true, cancelable = true) =>
        navigation.dispatchEvent(
          Object.assign(new Event("navigate", { cancelable }), {
            navigationType: "traverse",
            destination: { index, sameDocument },
          })
        );
      expect(move(2)).toBe(true);
      expect(move(0, false)).toBe(true);
      expect(move(0, true, false)).toBe(true);
      act(() => {
        expect(move(0)).toBe(false);
      });
      fireEvent.click(await screen.findByText("Keep editing"));
      expect(screen.getByLabelText("Note")).toHaveValue("unsaved");
      uninstall();
      expect(move(0)).toBe(true);
      uninstall = () => undefined;
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets a focused POS search handle Escape but ignores the permanent inventory list", async () => {
    render(
      <>
        <Surface dirty />
        <div data-pos-product-search="true">
          <input aria-label="Product" role="combobox" aria-expanded="true" defaultValue="Rice" />
        </div>
        <div role="listbox" data-pos-product-list="true" />
      </>
    );
    const search = screen.getByLabelText("Product");
    search.focus();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    search.blur();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(await screen.findByText("Keep editing"));
    expect(screen.getByLabelText("Note")).toHaveValue("unsaved");
  });

  it("requests a browser warning only while the active editor has unsaved changes", () => {
    const leave = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const view = render(<Surface />);
    expect(leave()).toBe(true);
    view.rerender(<Surface dirty />);
    expect(leave()).toBe(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    view.rerender(<Surface />);
    expect(leave()).toBe(true);
    view.unmount();
    expect(leave()).toBe(true);
  });

  it.each(["header", "hook", "POS", "Android", "iOS", "browser", "keyboard"])(
    "uses one layer, prompt and traversal for %s",
    async (source) => {
      render(<Surface dirty panel />);
      const input = screen.getByLabelText("Note");
      const key = getWorkspaceHistoryEntryKey();
      function press() {
        if (source === "browser") history.back();
        else if (source === "Android") android();
        else if (source === "iOS") swipe();
        else if (source === "header") fireEvent.click(screen.getByTestId("custom-return"));
        else if (source === "keyboard") fireEvent.keyDown(document, { key: "Escape" });
        else fireEvent.click(screen.getByText(source === "hook" ? "Parent" : "POS"));
      }
      act(press);
      await waitFor(() => expect(screen.queryByText("Details")).toBeNull());
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(getWorkspaceHistoryEntryKey()).toBe(key);
      act(press);
      fireEvent.click(await screen.findByText("Keep editing"));
      expect(screen.getByLabelText("Note")).toBe(input);
      expect(getWorkspaceHistoryEntryKey()).toBe(key);
      act(press);
      fireEvent.click(await screen.findByText("Discard changes"));
      await waitFor(() => expect(location.pathname + location.search + location.hash).toBe(origin));
      expect(exitApp).not.toHaveBeenCalled();
      expect(rawBack).not.toHaveBeenCalled();
    }
  );

  it("ignores ordinary scrolling, short swipes, reverse swipes and canceled touches", () => {
    const back = vi.spyOn(history, "back").mockImplementation(() => undefined);
    swipe(100);
    swipe(10, 40);
    swipe(10, 80, 150);
    swipe(10, -100);
    fireEvent.touchStart(document, { touches: [{ identifier: 1, clientX: 5, clientY: 200 }] });
    fireEvent.touchCancel(document);
    fireEvent.touchEnd(document, { touches: [], changedTouches: [{ identifier: 1, clientX: 180, clientY: 200 }] });
    expect(back).not.toHaveBeenCalled();
    swipe();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("stays at the first scoped entry even if Android still reports device history", () => {
    uninstall();
    uninstall = installErpNavigationHistory("owner:8");
    const back = vi.spyOn(history, "back");
    render(<Surface dirty />);
    expect(screen.queryByTestId("custom-return")).toBeNull();
    act(android);
    fireEvent.click(screen.getByText("Parent"));
    fireEvent.click(screen.getByText("POS"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(exitApp).not.toHaveBeenCalled();
    expect(rawBack).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("does not re-enter another company on same-document browser Back", async () => {
    uninstall();
    uninstall = installErpNavigationHistory("owner:8");
    const key = getWorkspaceHistoryEntryKey();
    const go = vi.spyOn(history, "go");
    history.back();
    await waitFor(() => expect(go).toHaveBeenCalledWith(1));
    await waitFor(() => expect(getWorkspaceHistoryEntryKey()).toBe(key));
    expect(location.pathname + location.search + location.hash).toBe(editor);
  });

  it("cancels a pending leave prompt on a second browser Back without adding history", async () => {
    render(<Surface dirty />);
    const length = history.length;
    history.back();
    await screen.findByRole("alertdialog");
    history.back();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(location.pathname + location.search + location.hash).toBe(editor);
    expect(history.length).toBe(length);
  });

  it("distinguishes duplicate URLs and allows Forward to restore the next visit", async () => {
    const previous = getWorkspaceHistoryEntryKey();
    history.pushState({}, "", editor);
    const next = getWorkspaceHistoryEntryKey();
    render(<Surface panel />);
    history.back();
    await waitFor(() => expect(screen.queryByText("Details")).toBeNull());
    expect(getWorkspaceHistoryEntryKey()).toBe(next);
    history.back();
    await waitFor(() => expect(getWorkspaceHistoryEntryKey()).toBe(previous));
    history.forward();
    await waitFor(() => expect(getWorkspaceHistoryEntryKey()).toBe(next));
  });
});
