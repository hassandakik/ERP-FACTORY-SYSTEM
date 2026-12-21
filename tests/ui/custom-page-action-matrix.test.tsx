import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomPageActionMatrix } from "@/pages/settings/users/CustomPageActionMatrix";
import { newCustomType } from "@shared/customTypeEditorTools";
import { stockItemActionPolicy } from "@/pages/stockitems/useStockItemActionPolicy";

afterEach(cleanup);
describe("page action selections", () => {
  it("starts empty, enables one exact mutation and keeps delete independent", () => {
    const entry = newCustomType("test", "Warehouse");
    const update = vi.fn();
    const view = render(<CustomPageActionMatrix entry={entry} update={update} search="/stock?tab=items" />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Restrict reviewed operations individually" }));
    const restricted = update.mock.calls[0][0];
    expect(restricted.pageActionSignatures).toEqual([]);
    view.rerender(<CustomPageActionMatrix entry={restricted} update={update} search="/stock?tab=items" />);
    fireEvent.click(screen.getByRole("checkbox", { name: "/stock?tab=items stock items · edit" }));
    const edited = update.mock.calls[1][0];
    expect(edited.pageActionSignatures).toEqual(["PATCH /api/stock-items/:id"]);
    expect(edited.businessActions).toEqual([{ resource: "erp.stock_items", action: "edit" }]);
    expect(stockItemActionPolicy(edited.pageActionSignatures)).toEqual({
      create: false,
      edit: true,
      delete: false,
      template: false,
    });
    expect(screen.getAllByLabelText("Not reviewed").length).toBeGreaterThan(0);
  });
  it("leaves existing types untouched without the explicit pilot field", () => {
    expect(stockItemActionPolicy(undefined)).toBeUndefined();
    expect(stockItemActionPolicy([])).toEqual({ create: false, edit: false, delete: false, template: false });
  });
});
