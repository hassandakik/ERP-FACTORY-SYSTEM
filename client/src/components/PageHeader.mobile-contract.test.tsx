import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  it("keeps up to three actions on the row", () => {
    render(
      <PageHeader title="Stock">
        <button type="button">Export</button>
        <button type="button">Print</button>
        <button type="button">Add</button>
      </PageHeader>
    );

    expect(screen.queryByTestId("button-page-header-more")).toBeNull();
    expect(screen.queryByTestId("page-header-more-actions")).toBeNull();
  });

  it("puts the primary (last) action and a More toggle first when there are more than three", () => {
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
    const extra = screen.getByTestId("page-header-more-actions");
    // Phones: the four secondary actions wait behind "More"; from `sm` the wrapper is `contents`.
    expect(extra.className).toContain("hidden");
    expect(extra.className).toContain("sm:contents");
    expect(extra.querySelectorAll("button")).toHaveLength(4);
    expect(more.className).toContain("sm:hidden");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(more.getAttribute("aria-controls")).toBe(extra.id);
    // Source order is unchanged, so desktop shows the actions exactly as before.
    const labels = Array.from(screen.getByTestId("page-header-actions").querySelectorAll("button")).map(
      (b) => b.textContent
    );
    expect(labels.slice(0, 5)).toEqual(["Refresh", "Profitability", "By sack", "Supplier import", "Add Product"]);

    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(extra.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(extra.className).toContain("grid");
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
