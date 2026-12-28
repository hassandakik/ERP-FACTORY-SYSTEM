import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { sumRows } from "@/lib/sumRows";
import { emulateViewport } from "../../../../tests/ui/viewport";
import { DataTable, type DataTableColumn } from "./data-table";
import { TableTotals } from "./table-totals";

interface Item {
  id: number;
  name: string;
  qty: number;
}

const items: Item[] = [
  { id: 1, name: "Shirts", qty: 12 },
  { id: 2, name: "Bags", qty: 3 },
  { id: 3, name: "Coats", qty: 40 },
];

const columns: DataTableColumn<Item>[] = [
  { id: "ordinal", header: "#", phone: "hidden", cell: (_row, index) => index + 1 },
  { id: "name", header: "Item", value: (row) => row.name },
  {
    id: "qty",
    header: "Qty",
    numeric: true,
    value: (row) => row.qty,
    total: (rows) => sumRows(rows, (row) => row.qty),
  },
];

const footerCells = () => {
  const footer = document.querySelector("tfoot");
  return footer ? [...footer.querySelectorAll("td")].map((cell) => cell.textContent) : [];
};

afterEach(cleanup);

describe("DataTable totals", () => {
  it("adds up the listed rows under a named total bar", () => {
    const { rerender } = render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} />);
    expect(footerCells()).toEqual(["", "Total", "55"]);
    // Filtering the rows moves the total with them.
    rerender(<DataTable columns={columns} rows={items.slice(0, 2)} rowKey={(row) => row.id} />);
    expect(footerCells()).toEqual(["", "Total", "15"]);
  });

  it("covers every page when only one page of rows is listed", () => {
    render(<DataTable columns={columns} rows={items.slice(0, 1)} totalRows={items} rowKey={(row) => row.id} />);
    expect(footerCells()).toEqual(["", "Total", "55"]);
  });

  it("shows no total for an incomplete or empty list", () => {
    const { rerender } = render(<DataTable columns={columns} rows={items} totalRows={null} rowKey={(row) => row.id} />);
    expect(footerCells()).toEqual([]);
    rerender(<DataTable columns={columns} rows={items.slice(0, 0)} rowKey={(row) => row.id} emptyMessage="Nothing" />);
    expect(footerCells()).toEqual([]);
  });

  it("shows the totals as their own card on phones", () => {
    emulateViewport(390);
    render(<DataTable columns={columns} rows={items} rowKey={(row) => row.id} />);
    const card = document.querySelector<HTMLElement>("[data-data-table-totals]");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("Total")).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText("55")).toBeInTheDocument();
  });
});

describe("TableTotals", () => {
  it("lines its figures up with the columns of a hand-written table", () => {
    render(
      <table>
        <TableTotals labelSpan={2} totals={["5", null, "9"]} trailing={3} />
      </table>
    );
    const cells = within(screen.getByRole("row")).getAllByRole("cell") as HTMLTableCellElement[];
    expect(cells.map((cell) => cell.textContent)).toEqual(["Total", "5", "", "9", ""]);
    expect(cells.reduce((columnCount, cell) => columnCount + cell.colSpan, 0)).toBe(8);
  });
});
