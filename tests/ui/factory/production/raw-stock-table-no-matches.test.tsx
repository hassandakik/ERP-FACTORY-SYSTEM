/**
 * The raw stock table outside a selected company: a source without a free
 * balance counts as zero and is listed only with the zero balances, and a
 * column rule that hides every shown source says so on phone and desktop
 * instead of the empty-stock text.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { RawStockTable } from "@/pages/factory/production-raw-stock/RawStockTable";
import { providersWrapper } from "../../helpers";
import { ATLAS, LOCAL, stockRow } from "./rawStockFixtures";

it("hides sources with no free balance and says when a rule hides every source", async () => {
  const user = userEvent.setup();
  const unknownFree = stockRow({ supplierId: 9, supplierName: "Unweighed Co", freeKg: "" });
  render(
    <RawStockTable
      rawStock={[ATLAS, LOCAL, unknownFree]}
      onAdjust={vi.fn()}
      onDeduct={vi.fn()}
      onAddToBatch={vi.fn()}
      onNewMaterial={vi.fn()}
    />,
    { wrapper: providersWrapper() }
  );
  expect(screen.getAllByText("Local Sweep").length).toBeGreaterThan(0);
  expect(screen.queryByText("Unweighed Co")).toBeNull();

  await user.click(screen.getByTestId("button-toggle-zero-balance"));
  expect(screen.getAllByText("Unweighed Co").length).toBeGreaterThan(0);

  await user.click(screen.getByTestId("factory-raw-stock-desktop-source"));
  const filter = await screen.findByRole("dialog", { name: "Source / Supplier column filter" });
  await user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  await waitFor(() => expect(screen.getAllByText("No sources match the column filters.")).toHaveLength(2));
  expect(screen.queryByText("All sources currently have a zero free balance.")).toBeNull();
  expect(screen.queryByText("Local Sweep")).toBeNull();
});
