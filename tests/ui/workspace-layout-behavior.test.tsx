/**
 * Phase 10 UI consistency contracts, rendered: the shared workspace primitives
 * produce a keyboard-reachable labelled table region, phone-first toolbars and
 * action bars (stacked, then two columns from 360px, then a row), the page
 * header's semantic navigation with record cursor controls fed by the cursor
 * navigation context, and page states whose pending action is busy and
 * disabled while the secondary action is held.
 */
import React, { useEffect } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-back-to-parent", () => ({ useBackToParent: () => vi.fn() }));
vi.mock("@/lib/parent-routes", () => ({ getParentRoute: () => "/inventory" }));
vi.mock("@/lib/erp-navigation-history", () => ({ canGoBackToPreviousErpLocation: () => false }));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "erp" }));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/stock-items/1", vi.fn()],
}));

import {
  FormActionBar,
  ResponsiveTableFrame,
  WorkspaceActions,
  WorkspaceToolbar,
} from "@/components/ui/workspace-layout";
import { PageHeader } from "@/components/PageHeader";
import { CursorNavProvider, useCursorNav } from "@/contexts/CursorNavContext";
import { EmptyState, ErrorState } from "@/components/ui/page-state";

const classes = (element: Element) => element.className.split(/\s+/);

afterEach(() => cleanup());

describe("Phase 10 UI consistency contracts", () => {
  it("renders a focusable, labelled, horizontally scrolling table frame", () => {
    render(
      <ResponsiveTableFrame data-testid="frame" className="max-h-96">
        <table />
      </ResponsiveTableFrame>
    );
    const frame = screen.getByRole("region", { name: "Scrollable data table" });
    expect(frame).toHaveAttribute("tabindex", "0");
    expect(classes(frame)).toEqual(expect.arrayContaining(["overflow-x-auto", "min-w-0", "max-h-96"]));
  });

  it("stacks toolbars and action bars on phones and lines them up from the small breakpoint", () => {
    render(
      <>
        <WorkspaceToolbar data-testid="toolbar">
          <input aria-label="Search" />
        </WorkspaceToolbar>
        <FormActionBar data-testid="form-actions">
          <button>Cancel</button>
          <button>Save</button>
        </FormActionBar>
        <WorkspaceActions data-testid="actions">
          <button>Export</button>
        </WorkspaceActions>
      </>
    );
    expect(classes(screen.getByTestId("toolbar"))).toEqual(
      expect.arrayContaining(["flex-col", "sm:flex-row", "[&_input]:w-full", "**:[[role=combobox]]:w-full"])
    );
    for (const id of ["form-actions", "actions"]) {
      // Primary action last in source, first on phones; two columns from 360px; a row from sm.
      expect(classes(screen.getByTestId(id)), id).toEqual(
        expect.arrayContaining(["flex-col-reverse", "min-[360px]:grid-cols-2", "sm:flex-row", "sm:[&_button]:w-auto"])
      );
      expect(screen.getByTestId(id).className, id).not.toMatch(/\bxs:/);
    }
  });

  it("gives the page header semantic navigation with record cursor controls", () => {
    const onUp = vi.fn();
    const onDown = vi.fn();
    function RecordCursor({ clear }: { clear?: boolean }) {
      const { registerCursorNav, clearCursorNav } = useCursorNav();
      useEffect(() => {
        if (clear) clearCursorNav();
        else registerCursorNav({ canNavigateUp: false, canNavigateDown: true, onUp, onDown });
      }, [clear, clearCursorNav, registerCursorNav]);
      return null;
    }
    const view = (clear?: boolean) => (
      <CursorNavProvider>
        <RecordCursor clear={clear} />
        <PageHeader title="Stock item" subtitle="Movement history" showBackButton={false}>
          <button>Export</button>
        </PageHeader>
      </CursorNavProvider>
    );
    const { rerender } = render(view());

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("heading", { name: "Stock item" }));
    const navigation = screen.getByRole("navigation", { name: "Page navigation" });
    const previous = screen.getByRole("button", { name: "Previous record" });
    const next = screen.getByRole("button", { name: "Next record" });
    expect(navigation).toContainElement(previous);
    expect(previous).toBeDisabled();
    fireEvent.click(next);
    expect(onDown).toHaveBeenCalledTimes(1);

    const subtitle = screen.getByTestId("text-page-subtitle");
    expect(subtitle.tagName).toBe("P");
    expect(subtitle).toHaveClass("text-muted-foreground");
    expect(screen.getByTestId("page-header-actions")).toContainElement(screen.getByRole("button", { name: "Export" }));

    rerender(view(true));
    expect(screen.queryByRole("button", { name: "Next record" })).not.toBeInTheDocument();
  });

  it("marks a pending page-state action busy and holds the secondary action", () => {
    const retry = vi.fn();
    const back = vi.fn();
    const { rerender } = render(
      <ErrorState actionLabel="Retry" onAction={retry} secondaryActionLabel="Go back" onSecondaryAction={back} />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect([retry, back].map((fn) => fn.mock.calls.length)).toEqual([1, 1]);

    rerender(
      <ErrorState
        actionLabel="Retry"
        onAction={retry}
        actionPending
        secondaryActionLabel="Go back"
        onSecondaryAction={back}
      />
    );
    const pending = screen.getByRole("button", { name: "Retry" });
    expect(pending).toHaveAttribute("aria-busy", "true");
    expect(pending).toBeDisabled();
    expect(screen.getByRole("button", { name: "Go back" })).toBeDisabled();
    expect(pending.querySelector("svg")).toHaveClass("motion-reduce:animate-none");

    rerender(<EmptyState title="No containers" />);
    expect(screen.getByRole("status")).toHaveTextContent("No containers");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
