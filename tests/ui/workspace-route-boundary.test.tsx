import { render, screen } from "@testing-library/react";

import { WorkspaceConsistencyBoundary, WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";

function PendingRoute(): never {
  throw new Promise(() => undefined);
}

describe("workspace route consistency boundary", () => {
  it("marks every wrapped module with the shared UX contract", () => {
    render(
      <WorkspaceConsistencyBoundary>
        <button type="button">Save</button>
      </WorkspaceConsistencyBoundary>
    );

    expect(
      screen.getByRole("button", { name: "Save" }).closest('[data-ux-consistency-boundary="true"]')
    ).not.toBeNull();
  });

  it("uses the full available width including very wide workspaces", () => {
    render(
      <WorkspaceConsistencyBoundary>
        <button type="button">Inventory</button>
      </WorkspaceConsistencyBoundary>
    );
    const boundary = screen.getByRole("button", { name: "Inventory" }).closest("[data-ux-consistency-boundary]");
    expect(boundary).toHaveClass("w-full", "min-w-0", "max-w-full");
    expect(boundary).not.toHaveClass("min-[1800px]:max-w-[1600px]");
  });

  it("allows full-height canvases to shrink with the available viewport", () => {
    render(
      <WorkspaceConsistencyBoundary fill>
        <button type="button">Checkout</button>
      </WorkspaceConsistencyBoundary>
    );
    const boundary = screen.getByRole("button", { name: "Checkout" }).closest("[data-ux-consistency-boundary]");
    expect(boundary).toHaveClass("h-full", "min-h-0");
  });

  it("uses the standard accessible loading state while a route is pending", () => {
    render(
      <WorkspaceRouteBoundary
        resetKey="/example"
        loadingTitle="Loading example"
        loadingDescription="Preparing example data."
      >
        <PendingRoute />
      </WorkspaceRouteBoundary>
    );

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading example")).toBeInTheDocument();
    expect(screen.getByText("Preparing example data.")).toBeInTheDocument();
  });
});
