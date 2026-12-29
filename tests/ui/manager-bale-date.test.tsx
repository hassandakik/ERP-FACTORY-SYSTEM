import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StockEntryHistoryEditableDateCell } from "@/pages/stockentryhistory/EditableDateCell";

it("renders locked dates as plain text even if an edit was open before a refresh", () => {
  const props = {
    stockEntryDate: "2026-12-28",
    editKey: "bale",
    editingDateKey: "bale",
    setEditingDateKey: vi.fn(),
    onSave: vi.fn(),
    formatDisplayDate: (date: string) => date,
  };
  const view = render(<StockEntryHistoryEditableDateCell {...props} entry={props} />);
  expect(screen.getByDisplayValue(props.stockEntryDate)).toBeInTheDocument();
  view.rerender(<StockEntryHistoryEditableDateCell {...props} entry={{ ...props, canEditDate: false }} />);
  expect(screen.getByText(props.stockEntryDate)).toBeInTheDocument();
  expect(screen.queryByDisplayValue(props.stockEntryDate)).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});
