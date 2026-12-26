import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { emulateViewport } from "../../../../tests/ui/viewport";
import { DataTable, type DataTableColumn } from "./data-table";

interface Item {
  id: number;
  name: string;
  qty: number;
  price: string | null;
}

const items: Item[] = [
  { id: 1, name: "Shirts", qty: 12, price: "4.50" },
  { id: 2, name: "Bags", qty: 3, price: null },
  { id: 3, name: "Coats", qty: 40, price: "19.00" },
];

const noItems: Item[] = [];

const columns: DataTableColumn<Item>[] = [
  { id: "name", header: "Item", value: (row) => row.name, sortable: true },
  { id: "qty", header: "Qty", value: (row) => row.qty, numeric: true, sortable: true, footer: "55" },
  {
    id: "price",
    header: "Price",
    value: (row) => row.price,
    numeric: true,
    format: (value) => (value == null ? "—" : `USD ${value}`),
    cellProps: (row) => ({ "data-testid": `price-${row.id}` }),
  },
  {
    id: "actions",
    header: "",
    label: "Actions",
    phone: "actions",
    cell: (row) => <button type="button">Open {row.name}</button>,
  },
];

function bodyNames() {
  const body = screen.getAllByRole("rowgroup")[1];
  return within(body)
    .getAllByRole("row")
    .map((row) => within(row).getAllByRole("cell")[0].textContent);
}

afterEach(cleanup);

describe("DataTable on desktop", () => {
  it("renders configured columns with logical alignment and test ids", () => {
    render(
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        rowProps={(row) => ({ "data-testid": `row-${row.id}` })}
        data-testid="items"
      />
    );
    expect(screen.getByTestId("items").tagName).toBe("TABLE");
    expect(screen.getByTestId("row-2")).toBeInTheDocument();
    expect(screen.getByTestId("price-1")).toHaveTextContent("USD 4.50");
    // Numeric columns use logical end alignment so RTL pages mirror them.
    expect(screen.getByTestId("price-1")).toHaveClass("text-end");
    expect(screen.getByTestId("price-1")).not.toHaveClass("text-right");
    expect(screen.getByRole("columnheader", { name: /Qty/ })).toHaveClass("text-end");
    expect(screen.getByRole("columnheader", { name: /Item/ })).toHaveClass("text-start");
    // An empty visual header still names the column for screen readers.
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    // Column footers render a totals row.
    expect(screen.getByText("55").closest("tfoot")).not.toBeNull();
  });

  it("hides the totals with the rows, unless they are kept for an empty list", () => {
    const { rerender } = render(<DataTable columns={columns} rows={noItems} rowKey={(row) => row.id} />);
    expect(screen.queryByText("55")).toBeNull();
    rerender(<DataTable columns={columns} rows={noItems} rowKey={(row) => row.id} footerWhenEmpty stickyFooter />);
    expect(screen.getByText("No records found.")).toBeInTheDocument();
    expect(screen.getByText("55").closest("tfoot")).toHaveClass("sticky", "bottom-0");
    // While loading there is nothing true to total yet.
    rerender(<DataTable columns={columns} rows={noItems} rowKey={(row) => row.id} footerWhenEmpty loading />);
    expect(screen.queryByText("55")).toBeNull();
  });

  it("sorts by a header and toggles direction", () => {
    render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} />);
    expect(bodyNames()).toEqual(["Shirts", "Bags", "Coats"]);

    fireEvent.click(screen.getByRole("button", { name: /Qty/ }));
    expect(bodyNames()).toEqual(["Bags", "Shirts", "Coats"]);
    expect(screen.getByRole("columnheader", { name: /Qty/ })).toHaveAttribute("aria-sort", "ascending");

    fireEvent.click(screen.getByRole("button", { name: /Qty/ }));
    expect(bodyNames()).toEqual(["Coats", "Shirts", "Bags"]);
    expect(screen.getByRole("columnheader", { name: /Qty/ })).toHaveAttribute("aria-sort", "descending");
  });

  it("leaves row order to the page when sorting is controlled", () => {
    const onSortChange = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        sort={{ columnId: "name", direction: "asc" }}
        onSortChange={onSortChange}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Item/ }));
    expect(onSortChange).toHaveBeenCalledWith({ columnId: "name", direction: "desc" });
    expect(bodyNames()).toEqual(["Shirts", "Bags", "Coats"]);
  });

  it("shows empty, loading and error states", () => {
    const { rerender } = render(
      <DataTable columns={columns} rows={[] as Item[]} rowKey={(row) => row.id} emptyMessage="Nothing to review." />
    );
    expect(screen.getByText("Nothing to review.")).toBeInTheDocument();
    expect(screen.queryByText("55")).toBeNull();

    rerender(<DataTable columns={columns} rows={[] as Item[]} rowKey={(row) => row.id} loading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");

    rerender(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} error={new Error("boom")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the data.");
    expect(screen.queryByText("Shirts")).toBeNull();
  });

  it("selects rows with the keyboard and moves focus with the arrow keys", () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        onRowClick={onRowClick}
        isRowSelected={(row) => row.id === 2}
        rowProps={(row) => ({ "data-testid": `row-${row.id}` })}
      />
    );
    const first = screen.getByTestId("row-1");
    expect(first).toHaveAttribute("tabindex", "0");
    expect(screen.getByTestId("row-2")).toHaveAttribute("aria-selected", "true");
    expect(first).toHaveAttribute("aria-selected", "false");

    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByTestId("row-2"));
    fireEvent.keyDown(screen.getByTestId("row-2"), { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith(items[1], 1);
    fireEvent.keyDown(screen.getByTestId("row-2"), { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("row-3"));
    fireEvent.click(screen.getByTestId("row-1"));
    expect(onRowClick).toHaveBeenLastCalledWith(items[0], 0);
  });

  it("renders row headers, merged cells and a full-width detail row", () => {
    interface Line {
      group: string;
      first: boolean;
      metric: string;
      value: number;
    }
    const lines: Line[] = [
      { group: "March", first: true, metric: "Sales", value: 10 },
      { group: "March", first: false, metric: "Returns", value: 2 },
    ];
    render(
      <DataTable<Line>
        columns={[
          {
            id: "group",
            header: "Month",
            rowHeader: true,
            rowSpan: (line) => (line.first ? 2 : 0),
            cell: (l) => l.group,
          },
          { id: "metric", header: "Metric", cell: (line) => line.metric },
          { id: "value", header: "Value", numeric: true, value: (line) => line.value },
        ]}
        rows={lines}
        rowKey={(line) => line.metric}
        renderRowDetail={(line) => (line.metric === "Returns" ? <p>Two coats came back</p> : null)}
      />
    );
    const header = screen.getByRole("rowheader", { name: "March" });
    expect(header).toHaveAttribute("scope", "row");
    expect(header).toHaveAttribute("rowspan", "2");
    const body = screen.getAllByRole("rowgroup")[1];
    const rows = within(body).getAllByRole("row");
    // The merged month cell is left out of the second line, and the detail row spans every column.
    expect(rows).toHaveLength(3);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Returns", "2"]);
    const detail = within(rows[2]).getByRole("cell");
    expect(detail).toHaveTextContent("Two coats came back");
    expect(detail).toHaveAttribute("colspan", "3");
  });

  it("renders chunked rows inside the same table", () => {
    render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} chunked data-testid="items" />);
    expect(screen.getByTestId("items").tagName).toBe("TABLE");
    expect(bodyNames()).toEqual(["Shirts", "Bags", "Coats"]);
  });
});

describe("DataTable windowing for long lists", () => {
  // An observer that never reports, as for chunks that are far below the viewport.
  class SilentObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
    takeRecords() {
      return [];
    }
  }
  const many = (count: number): Item[] =>
    Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}`, qty: i, price: null }));
  // Data rows only: the "Show all" control and the spacer rows of unmounted chunks are left out.
  const mountedRows = (table: HTMLElement) =>
    Array.from(table.querySelectorAll("tbody tr:not([aria-hidden])")).filter(
      (row) => !row.querySelector("button[aria-pressed]")
    ).length;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mounts only the first chunk of a long table and offers to show everything", () => {
    vi.stubGlobal("IntersectionObserver", SilentObserver);
    render(<DataTable columns={columns} rows={many(400)} rowKey={(row) => row.id} data-testid="items" />);
    expect(mountedRows(screen.getByTestId("items"))).toBe(40);
    fireEvent.click(screen.getByRole("button", { name: "Show all 400 rows" }));
    expect(mountedRows(screen.getByTestId("items"))).toBe(400);
  });

  it("keeps every row mounted when the page turns windowing off", () => {
    vi.stubGlobal("IntersectionObserver", SilentObserver);
    render(
      <DataTable columns={columns} rows={many(400)} rowKey={(row) => row.id} virtualize={false} data-testid="items" />
    );
    expect(mountedRows(screen.getByTestId("items"))).toBe(400);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("renders shorter tables in full", () => {
    vi.stubGlobal("IntersectionObserver", SilentObserver);
    render(<DataTable columns={columns} rows={many(200)} rowKey={(row) => row.id} data-testid="items" />);
    expect(mountedRows(screen.getByTestId("items"))).toBe(200);
  });

  it("does not window a long table whose columns merge cells across rows", () => {
    vi.stubGlobal("IntersectionObserver", SilentObserver);
    const merged: DataTableColumn<Item>[] = [
      { ...columns[0], rowSpan: (_row, index) => (index % 2 === 0 ? 2 : 0) },
      columns[1],
    ];
    render(<DataTable columns={merged} rows={many(400)} rowKey={(row) => row.id} data-testid="items" />);
    expect(mountedRows(screen.getByTestId("items"))).toBe(400);
  });
});

describe("DataTable on a phone", () => {
  it("renders each row as a card with a title, labelled fields and an action footer", () => {
    emulateViewport(390);
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        rowProps={(row) => ({ "data-testid": `row-${row.id}` })}
        onRowClick={onRowClick}
        data-testid="items"
      />
    );
    expect(screen.queryByRole("table")).toBeNull();
    const list = screen.getByTestId("items");
    expect(list.tagName).toBe("UL");
    const card = screen.getByTestId("row-1");
    expect(card.tagName).toBe("LI");
    expect(card.querySelector("[data-card-title]")).toHaveTextContent("Shirts");
    const terms = Array.from(card.querySelectorAll("dt")).map((term) => term.textContent);
    expect(terms).toEqual(["Qty", "Price"]);
    expect(screen.getByTestId("price-1")).toHaveTextContent("USD 4.50");
    const footer = card.querySelector("[data-card-actions]") as HTMLElement;
    fireEvent.click(within(footer).getByRole("button", { name: "Open Shirts" }));
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith(items[0], 0);
    // Column footers become a totals card.
    expect(list.querySelector("[data-data-table-totals]")).toHaveTextContent("55");
  });

  it("keeps the totals card beside an empty list when the page asks for it", () => {
    emulateViewport(390);
    render(<DataTable columns={columns} rows={noItems} rowKey={(row) => row.id} footerWhenEmpty />);
    expect(screen.getByText("No records found.")).toBeInTheDocument();
    expect(document.querySelector("[data-data-table-totals]")).toHaveTextContent("55");
  });

  it("keeps the table when the page opts into sideways scrolling", () => {
    emulateViewport(390);
    render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} mobileLayout="scroll" />);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("switches between table and cards as the viewport changes", () => {
    const viewport = emulateViewport(1280, 900);
    render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    act(() => viewport.resize(390, 844));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });
});
