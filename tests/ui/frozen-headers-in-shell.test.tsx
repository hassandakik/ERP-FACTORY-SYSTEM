import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import { queryClient } from "@/lib/queryClient";

const table = (id: string) => (
  <table>
    <thead data-testid={id}>
      <tr>
        <th>Name</th>
      </tr>
    </thead>
  </table>
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("freezes the headings of the page and of dialogs opened over it", async () => {
  const visible = Object.assign([new DOMRect(0, 0, 10, 10)], { item: () => new DOMRect(0, 0, 10, 10) });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue(visible);
  render(
    <QueryClientProvider client={queryClient}>
      <Router hook={memoryLocation({ path: "/stock-items" }).hook}>
        <main id="main-content">
          <WorkspaceRouteBoundary resetKey="/stock-items" loadingTitle="Loading" loadingDescription="Pending">
            {table("page")}
            {createPortal(<div role="dialog">{table("dialog")}</div>, document.body)}
          </WorkspaceRouteBoundary>
        </main>
      </Router>
    </QueryClientProvider>
  );
  const offset = (id: string) => screen.getByTestId(id).style.getPropertyValue("--frozen-header-offset");
  await waitFor(() => expect(offset("page")).toBe("0px"));
  expect(offset("dialog")).toBe("0px");
});
