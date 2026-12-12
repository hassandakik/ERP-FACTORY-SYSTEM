import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExcelDataTable, type ExcelColumn, type ScopedHeaderState } from "./data-table-excel";
import { ERP_PHONE_LAYOUT_QUERY } from "@/lib/breakpoints";

const viewport = { phone: false };
// Drive the real phone-layout hook through the media query it reads.
const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query === ERP_PHONE_LAYOUT_QUERY && viewport.phone,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
});

const rows = [
  { id: 1, name: "A", qty: 0 },
  { id: 2, name: "B", qty: 3 },
  { id: 3, name: "C", qty: 8 },
];
type Row = (typeof rows)[number];
const columns: ExcelColumn<Row>[] = [
  {
    id: "name",
    header: "Name",
    value: (r) => r.name,
    excelFilter: { label: "Name", kind: "text", value: (r) => r.name },
  },
  {
    id: "qty",
    header: "Qty",
    value: (r) => r.qty,
    numeric: true,
    excelFilter: { label: "Qty", kind: "number", value: (r) => r.qty },
  },
  { id: "actions", header: "Actions", phone: "actions", cell: () => null },
];
function loaded(scope: string, complete = true) {
  return (
    <ExcelDataTable
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      rowProps={(r) => ({ "data-testid": `row-${r.id}` })}
      filtering={{ mode: "loaded", scope, complete }}
    />
  );
}
function harness(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (child: React.ReactNode) => <QueryClientProvider client={client}>{child}</QueryClientProvider>;
  const result = render(wrap(node));
  return { ...result, rerender: (child: React.ReactNode) => result.rerender(wrap(child)) };
}
afterEach(() => {
  cleanup();
  viewport.phone = false;
});

describe("shared ExcelDataTable", () => {
  it("keeps controls mounted for zero matches and clears all rules", async () => {
    harness(loaded("company-a"));
    fireEvent.click(screen.getByRole("button", { name: "Filter Name" }));
    const menu = within(await screen.findByRole("dialog", { name: "Name column filter" }));
    fireEvent.click(menu.getByRole("button", { name: "Deselect all", exact: true }));
    fireEvent.click(menu.getByRole("button", { name: "Apply", exact: true }));
    expect(screen.queryByTestId("row-1")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter Name (filtered)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all column filters" }));
    expect(screen.getByTestId("row-1")).toBeInTheDocument();
  });
  it("resets on scope changes and never filters an incomplete list", async () => {
    const page = harness(loaded("company-a"));
    fireEvent.click(screen.getByRole("button", { name: "Filter Name" }));
    const menu = within(await screen.findByRole("dialog", { name: "Name column filter" }));
    fireEvent.click(menu.getByRole("button", { name: "Deselect all", exact: true }));
    fireEvent.click(menu.getByRole("button", { name: "Apply", exact: true }));
    page.rerender(loaded("company-b"));
    expect(screen.getByTestId("row-1")).toBeInTheDocument();
    page.rerender(loaded("company-a"));
    expect(screen.getByTestId("row-1")).toBeInTheDocument();
    page.rerender(loaded("company-a", false));
    expect(screen.queryByTestId("row-1")).toBeNull();
    expect(screen.getByText("Waiting for the complete authorized dataset.")).toBeInTheDocument();
  });
  it("mounts phone controls and preserves ordinary card labels", () => {
    viewport.phone = true;
    harness(loaded("phone"));
    const menu = within(screen.getByLabelText("Column filters"));
    expect(menu.getByRole("button", { name: "Filter Name" })).toBeInTheDocument();
    expect(menu.getByRole("button", { name: "Filter Qty" })).toBeInTheDocument();
    expect(screen.getByTestId("row-1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Filter Actions" })).toBeNull();
  });
  it("server mode submits rules and does not render a stale page", async () => {
    function Server() {
      const [state, setState] = useState<ScopedHeaderState>({ scope: "server", encoded: "" });
      return (
        <ExcelDataTable
          columns={columns}
          rows={rows.slice(0, 1)}
          rowKey={(r) => r.id}
          rowProps={(r) => ({ "data-testid": `row-${r.id}` })}
          filtering={{
            mode: "server",
            scope: "server",
            state,
            onChange: setState,
            requestKey: "page-1",
            resultState: { scope: "server", encoded: "", requestKey: "page-1" },
            loadOptions: async () => ({ values: ["A", "B"], nextOffset: null }),
            total: 100,
          }}
        />
      );
    }
    harness(<Server />);
    expect(screen.getByText("Showing 1 of 100 matching records")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filter Name" }));
    const menu = within(await screen.findByRole("dialog", { name: "Name column filter" }));
    fireEvent.click(menu.getByRole("button", { name: "Deselect all", exact: true }));
    fireEvent.click(menu.getByRole("button", { name: "Apply", exact: true }));
    expect(screen.queryByTestId("row-1")).toBeNull();
    expect(screen.getByText("Updating filtered records…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all column filters" }));
    expect(screen.getByTestId("row-1")).toBeInTheDocument();
  });
});
