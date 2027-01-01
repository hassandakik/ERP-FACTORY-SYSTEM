import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { emulateViewport } from "../../../../tests/ui/viewport";
import { DataTable, type DataTableColumn } from "./data-table";

type Line = { id: string; group: boolean; name: string; qty: number; status: string };

const lines: Line[] = [
  { id: "g", group: true, name: "Shirts", qty: 12, status: "" },
  { id: "a", group: false, name: "Shirt A", qty: 12, status: "Ready" },
];

const columns: DataTableColumn<Line>[] = [
  { id: "name", header: "Item", value: (line) => line.name, colSpan: (line) => (line.group ? 2 : 1) },
  { id: "status", header: "Status", value: (line) => line.status, colSpan: (line) => (line.group ? 0 : 1) },
  { id: "qty", header: "Qty", numeric: true, value: (line) => line.qty },
];

afterEach(cleanup);

describe("DataTable merged cells", () => {
  it("spans the columns a group heading covers", () => {
    render(<DataTable columns={columns} rows={lines} rowKey={(line) => line.id} />);
    const [, heading, line] = screen.getAllByRole("row");
    const cells = within(heading).getAllByRole("cell") as HTMLTableCellElement[];
    expect(cells.map((cell) => [cell.textContent, cell.colSpan])).toEqual([
      ["Shirts", 2],
      ["12", 1],
    ]);
    expect(within(line).getAllByRole("cell")).toHaveLength(3);
  });

  it("leaves the covered columns off that row's phone card", () => {
    emulateViewport(390);
    render(<DataTable columns={columns} rows={lines} rowKey={(line) => line.id} />);
    const [heading, line] = screen.getAllByRole("listitem");
    expect(within(heading).queryByText("Status")).not.toBeInTheDocument();
    expect(within(line).getByText("Status")).toBeInTheDocument();
  });
});

it("leaves a cell that shows nothing off the phone card", () => {
  emulateViewport(390);
  render(
    <DataTable
      columns={[columns[0], { id: "note", header: "Note", cell: (line: Line) => (line.group ? null : "Late") }]}
      rows={lines}
      rowKey={(line) => line.id}
    />
  );
  expect(screen.getAllByText("Note")).toHaveLength(1);
});
