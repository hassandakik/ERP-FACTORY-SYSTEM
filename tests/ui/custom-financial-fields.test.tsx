import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CustomDataReadEditor } from "@/pages/settings/users/CustomDataReadEditor";
import { RestrictedStockItemDetails } from "@/pages/stockitems/RestrictedStockItemDetails";
import { RestrictedPartyDirectory } from "@/pages/parties-hub/RestrictedPartyDirectory";
import { stockItemActionPolicy } from "@/pages/stockitems/useStockItemActionPolicy";
import { STOCK_TEMPLATE_EXPORT } from "@shared/customPageActions";
import { newCustomType } from "@shared/customTypeEditorTools";

import { providersWrapper } from "./helpers";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("requires explicit verified reads and preserves assignments when enabling or disabling masking", () => {
  const entry = { ...newCustomType("test", "Warehouse"), members: [4, 9] };
  const update = vi.fn();
  const view = render(<CustomDataReadEditor entry={entry} update={update} />, { wrapper: providersWrapper() });
  expect(screen.getByRole("checkbox", { name: /Mask financial fields/ })).toBeDisabled();
  view.rerender(<CustomDataReadEditor entry={{ ...entry, strictDataReads: true }} update={update} />);
  fireEvent.click(screen.getByRole("checkbox", { name: /Mask financial fields/ }));
  expect(update.mock.calls[0][0]).toMatchObject({ members: [4, 9], maskFinancialFields: true, strictDataReads: true });
  view.rerender(<CustomDataReadEditor entry={update.mock.calls[0][0]} update={update} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Restrict data reads (pilot)" }));
  expect(update.mock.calls[1][0].maskFinancialFields).toBeUndefined();
  expect(update.mock.calls[1][0].members).toEqual([4, 9]);
});

it("does not display stale or unexpected forbidden money in a stock detail response", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "X",
          name: "Test Stock",
          uom: "PCS",
          openingQty: "2",
          openingRate: "123.45",
          openingValue: "246.90",
          sellingPrice: "345.67",
        })
      )
    )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RestrictedStockItemDetails
        open
        onOpenChange={vi.fn()}
        stockItemId={1}
        stockItemName="Test Stock"
        fields={["fld_sell_price", "fld_cost_price"]}
        companyId={2}
      />
    </QueryClientProvider>
  );
  expect(await screen.findByText("345.67")).toBeInTheDocument();
  expect(screen.queryByText("123.45")).not.toBeInTheDocument();
  expect(screen.queryByText("246.90")).not.toBeInTheDocument();
  expect(stockItemActionPolicy(["PATCH /api/stock-items/:id", STOCK_TEMPLATE_EXPORT], [])).toEqual({
    create: false,
    edit: false,
    delete: false,
    template: true,
  });
});

it("shows a restricted party directory without financial widgets", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify([{ id: 1, code: "C", legalName: "Test Customer", openingBalance: "98765.43" }]))
      )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RestrictedPartyDirectory kind="customers" companyId={2} />
    </QueryClientProvider>
  );
  expect(await screen.findByText("Test Customer")).toBeInTheDocument();
  expect(screen.queryByText("98765.43")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Search parties" }), { target: { value: "missing" } });
  await waitFor(() => expect(screen.getByText("No matching parties.")).toBeInTheDocument());
});

it("permits only explicitly selected single-stock-item deletion even if cost and selling price are masked", () => {
  expect(stockItemActionPolicy(["DELETE /api/stock-items/:id"], [])).toEqual({
    create: false,
    edit: false,
    delete: true,
    template: false,
  });
  expect(stockItemActionPolicy([], [])?.delete).toBe(false);
});
