import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "./PageHeader";

const mocks = vi.hoisted(() => ({
  mode: "erp" as string,
  sharedBack: vi.fn(),
}));

vi.mock("@/contexts/CursorNavContext", () => ({
  useCursorNav: () => ({ config: null }),
}));

vi.mock("@/hooks/use-back-to-parent", () => ({
  useBackToParent: () => mocks.sharedBack,
}));

vi.mock("@/lib/parent-routes", () => ({
  getParentRoute: () => "/inventory",
}));

vi.mock("@/lib/erp-navigation-history", () => ({
  canGoBackToPreviousErpLocation: () => false,
}));

vi.mock("@/contexts/AppModeContext", () => ({
  useAppMode: () => mocks.mode,
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/stock-items/1/history"],
}));

beforeEach(() => {
  mocks.mode = "erp";
  mocks.sharedBack.mockReset();
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("PageHeader ERP mobile contract", () => {
  it("keeps contextual meta visible while explanatory subtitles are phone-hidden", () => {
    render(<PageHeader title="Stock Movement" subtitle="Explains the page" meta={<span>Item A · Main store</span>} />);

    expect(screen.getByTestId("text-page-meta").textContent).toBe("Item A · Main store");
    expect(screen.getByTestId("text-page-meta").className).not.toContain("hidden");
    expect(screen.getByTestId("text-page-subtitle").className).toContain("hidden");
    expect(screen.getByTestId("text-page-subtitle").className).toContain("sm:block");
    expect(screen.getByTestId("page-header").getAttribute("data-erp-mobile-header")).toBe("true");
  });

  it("uses a page-specific Back handler and preserves legacy Back test ids", () => {
    const onBack = vi.fn();
    render(<PageHeader title="Stock Flow Details" onBack={onBack} backButtonTestId="button-back-to-sales-report" />);

    const back = screen.getByTestId("button-back-to-sales-report");
    expect(back.getAttribute("aria-label")).toBe("Back");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(mocks.sharedBack).not.toHaveBeenCalled();
  });

  it("falls back to the shared history/parent Back handler", () => {
    render(<PageHeader title="Stock Item Monthly Summary" />);

    fireEvent.click(screen.getByTestId("button-back"));
    expect(mocks.sharedBack).toHaveBeenCalledTimes(1);
  });

  it("does not reserve an action row when every permission-gated action is hidden", () => {
    const canCreate = false;
    render(
      <PageHeader title="Accounts Overview">
        {canCreate && <button type="button">Create</button>}
        {null}
      </PageHeader>
    );

    expect(screen.queryByTestId("page-header-actions")).toBeNull();
  });

  it("renders visible actions in one labelled group", () => {
    render(
      <PageHeader title="Container Tracking">
        <button type="button">Export</button>
        <button type="button">Add</button>
      </PageHeader>
    );

    const actions = screen.getByTestId("page-header-actions");
    expect(actions.getAttribute("role")).toBe("group");
    expect(actions.getAttribute("aria-label")).toBe("Page actions");
    expect(actions.querySelectorAll("button")).toHaveLength(2);
  });

  it("keeps up to two actions on the row", () => {
    render(
      <PageHeader title="Stock">
        <button type="button">Export</button>
        <button type="button">Add</button>
      </PageHeader>
    );

    expect(screen.queryByTestId("button-page-header-more")).toBeNull();
    expect(screen.queryByTestId("page-header-more-actions")).toBeNull();
  });

  const hiddenLabels = () =>
    screen
      .queryAllByTestId("page-header-more-actions")
      .flatMap((run) => Array.from(run.children, (c) => c.textContent));
  const labelsInOrder = () =>
    Array.from(screen.getByTestId("page-header-actions").querySelectorAll("button"), (b) => b.textContent);

  it("finds the actions inside a layout wrapper and keeps the filled button in view", () => {
    render(
      <PageHeader title="Raw Stock">
        <div className="flex gap-2">
          <Button variant="outline">Refresh</Button>
          <Button>Add</Button>
          <>
            <Button variant="outline">Layers</Button>
            {null}
          </>
        </div>
      </PageHeader>
    );

    expect(hiddenLabels()).toEqual(["Refresh", "Layers"]);
    expect(labelsInOrder()).toEqual(["Refresh", "Add", "Layers", "More"]);
  });

  it("never leaves Delete as the one visible action, and keeps statuses in view", () => {
    render(
      <PageHeader title="Container">
        <Badge>Arrived</Badge>
        <Button variant="outline">Open</Button>
        <Button variant="outline">Export</Button>
        <Button variant="destructive">Delete</Button>
      </PageHeader>
    );

    expect(hiddenLabels()).toEqual(["Open", "Delete"]);
  });

  it("lets a page mark what a phone keeps in view", () => {
    render(
      <PageHeader title="Monthly summary">
        <Button>All months</Button>
        <div data-phone-primary>Period</div>
        <Button variant="outline">Export</Button>
      </PageHeader>
    );

    expect(hiddenLabels()).toEqual(["All months", "Export"]);
  });

  it("puts the primary (last) action and a More toggle first when there are more than two", () => {
    render(
      <PageHeader title="Retail Inventory">
        <button type="button">Refresh</button>
        <button type="button">Profitability</button>
        <button type="button">By sack</button>
        <button type="button">Supplier import</button>
        <button type="button">Add Product</button>
      </PageHeader>
    );

    const more = screen.getByTestId("button-page-header-more");
    const extras = screen.getAllByTestId("page-header-more-actions");
    // Phones: the four secondary actions wait behind "More"; from `sm` the wrappers are `contents`.
    expect(extras).toHaveLength(4);
    for (const extra of extras) {
      expect(extra.className).toMatch(/(^|\s)hidden(\s|$)/);
      expect(extra.className).toContain("sm:contents");
      expect(extra.querySelectorAll("button")).toHaveLength(1);
    }
    expect(more.className).toContain("sm:hidden");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(more.getAttribute("aria-controls")).toBe(extras.map((extra) => extra.id).join(" "));
    // Source order is unchanged, so desktop shows the actions exactly as before.
    const labels = Array.from(screen.getByTestId("page-header-actions").querySelectorAll("button")).map(
      (b) => b.textContent
    );
    expect(labels.slice(0, 5)).toEqual(["Refresh", "Profitability", "By sack", "Supplier import", "Add Product"]);

    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    for (const extra of extras) {
      expect(extra.className).not.toMatch(/(^|\s)hidden(\s|$)/);
      expect(extra.className).toContain("grid");
    }
  });

  it("keeps the same buttons in the page when another action appears after loading", () => {
    const header = (loaded: boolean) => (
      <PageHeader title="Profit check">
        <>
          <Button variant="outline">Add item</Button>
          <Button variant="outline">Import</Button>
          {loaded && <Button>Create proforma</Button>}
        </>
      </PageHeader>
    );
    const page = render(header(false));
    const before = [screen.getByText("Add item"), screen.getByText("Import")];
    page.rerender(header(true));

    expect(hiddenLabels()).toEqual(["Add item", "Import"]);
    expect([screen.getByText("Add item"), screen.getByText("Import")]).toEqual(before);
    expect(before.every((button) => button.isConnected)).toBe(true);
  });

  it.each(["factory", "properties", "pos"])("uses the shared phone header in the %s shell", (mode) => {
    mocks.mode = mode;
    render(
      <PageHeader title="Raw Stock" subtitle="Explanatory copy hides on phones" backTarget="/factory">
        <button type="button">Export</button>
      </PageHeader>
    );

    const header = screen.getByTestId("page-header");
    expect(header.getAttribute("data-erp-mobile-header")).toBe("true");
    expect(screen.getByTestId("text-page-subtitle").className).toContain("hidden sm:block");
    expect(screen.getByTestId("page-header-actions").getAttribute("role")).toBe("group");
  });
});
